package com.smartambulance.service;

import com.smartambulance.controller.Inputs;
import com.smartambulance.model.*;
import com.smartambulance.model.Types.*;
import com.smartambulance.repository.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
@Transactional
public class DispatchService {
    private final EmergencyRequestRepository requests;
    private final AmbulanceRepository ambulances;
    private final HospitalRepository hospitals;
    private final AppUserRepository users;
    private final RequestEventRepository events;
    private final RoutingService routing;
    private final JdbcTemplate jdbc;
    @Value("${app.dispatch-radius-km:40}") private double radius;
    @Value("${app.location-max-age-minutes:15}") private long maxAge;

    public DispatchService(EmergencyRequestRepository requests,AmbulanceRepository ambulances,
        HospitalRepository hospitals,AppUserRepository users,RequestEventRepository events,RoutingService routing,JdbcTemplate jdbc) {
        this.requests=requests;this.ambulances=ambulances;this.hospitals=hospitals;
        this.users=users;this.events=events;this.routing=routing;this.jdbc=jdbc;
    }
    public void lock() { jdbc.queryForObject("SELECT id FROM dispatch_mutex WHERE id=1 FOR UPDATE",Long.class); }
    private ResponseStatusException bad(String message) { return new ResponseStatusException(HttpStatus.CONFLICT,message); }
    private void event(EmergencyRequest r,String actor,String message) {
        RequestEvent e=new RequestEvent();e.requestId=r.id;e.actor=actor;e.message=message;e.occurredAt=Instant.now();events.save(e);
    }
    public boolean visible(EmergencyRequest r,AppUser user) {
        return switch(user.role) {
            case ADMIN -> true;
            case USER -> r.requesterId.equals(user.id);
            case HOSPITAL -> Objects.equals(user.hospitalId,r.hospitalId) && r.hospitalId!=null;
            case DRIVER -> user.id.equals(r.driverId);
        };
    }
    public EmergencyRequest accessible(Long id,AppUser user) {
        EmergencyRequest r=requests.findById(id).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"Request not found"));
        if(!visible(r,user)) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"Request not found");
        return r;
    }
    public EmergencyRequest create(Inputs.Request input,AppUser user) {
        if(user.role!=Role.USER && user.role!=Role.ADMIN) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Only users or dispatchers can request an ambulance");
        lock();
        var existing=requests.findByRequesterIdAndClientToken(user.id,input.clientToken());
        if(existing.isPresent()) return existing.get();
        if(user.role==Role.USER && requests.existsByRequesterIdAndStatusNotIn(user.id,List.of(Status.COMPLETED,Status.CANCELLED)))
            throw bad("You already have an active request. Open it to track or cancel it.");
        EmergencyRequest r=new EmergencyRequest();r.clientToken=input.clientToken();r.requesterId=user.id;
        r.patientName=input.patientName().strip();r.phone=input.phone().strip();r.address=input.address().strip();r.notes=input.notes().strip();
        r.urgency=input.urgency();r.latitude=input.latitude();r.longitude=input.longitude();r.status=Status.REQUESTED;
        r.createdAt=Instant.now();r.updatedAt=r.createdAt;requests.saveAndFlush(r);
        event(r,user.name,"Emergency request created. Urgency is caller-reported.");
        matchWaitingRequests();
        return r;
    }
    private boolean fresh(Ambulance a) { return a.locationUpdatedAt.isAfter(Instant.now().minus(maxAge,ChronoUnit.MINUTES)); }
    private void allocate(EmergencyRequest r,String actor) {
        var hospital=hospitals.findAllByOrderByNameAsc().stream()
            .filter(h->h.accepting && h.availableBeds>0 && RoutingService.distance(r.latitude,r.longitude,h.latitude,h.longitude)<=radius)
            .min(Comparator.comparingDouble(h->RoutingService.distance(r.latitude,r.longitude,h.latitude,h.longitude)));
        var candidates=ambulances.findAllByOrderByCodeAsc().stream()
            .filter(a->a.status==Availability.AVAILABLE && fresh(a) && users.findById(a.driverId).map(u->u.enabled).orElse(false))
            .filter(a->RoutingService.distance(a.latitude,a.longitude,r.latitude,r.longitude)<=radius)
            .sorted(Comparator.comparingDouble(a->RoutingService.distance(a.latitude,a.longitude,r.latitude,r.longitude)))
            .limit(3).toList();
        if(hospital.isEmpty() || candidates.isEmpty()) {
            r.dispatchReason=hospital.isEmpty()?"Waiting for an accepting hospital with an unreserved bed within the service radius."
                :"Waiting for an available ambulance with a recent location within the service radius.";
            return;
        }
        Map<Long,RoutingService.Route> routes=new HashMap<>();
        for(Ambulance a:candidates) routes.put(a.id,routing.route(a.latitude,a.longitude,r.latitude,r.longitude));
        // Never compare live travel times against unlike distance estimates when a provider partially fails.
        boolean allLive=routes.values().stream().allMatch(RoutingService.Route::trafficAware);
        if(!allLive) for(Ambulance a:candidates) routes.put(a.id,routing.estimate(a.latitude,a.longitude,r.latitude,r.longitude));
        Ambulance selected=candidates.stream().min(Comparator
            .comparingInt((Ambulance a)->routes.get(a.id).durationSeconds())
            .thenComparingDouble(a->routes.get(a.id).distanceKm()).thenComparing(a->a.id)).orElseThrow();
        var best=routes.get(selected.id); Hospital h=hospital.get();
        selected.status=Availability.ASSIGNED; h.availableBeds--;
        r.ambulanceId=selected.id;r.driverId=selected.driverId;r.hospitalId=h.id;r.status=Status.ASSIGNED;
        r.etaMinutes=best.etaMinutes();r.distanceKm=best.distanceKm();r.routeSource=best.source();r.updatedAt=Instant.now();
        r.dispatchReason="Lowest "+(allLive?"traffic-aware travel time":"estimated travel time")+" among the nearest "+candidates.size()
            +" available ambulance(s). Hospital selected by distance and unreserved bed availability.";
        event(r,actor,"Assigned "+selected.code+"; reserved one incoming bed at "+h.name+".");
    }
    private void dispatchWaiting(String actor) {
        requests.findByStatus(Status.REQUESTED).stream()
            .sorted(Comparator.comparingInt((EmergencyRequest r)->-r.urgency.ordinal()).thenComparing(r->r.createdAt))
            .forEach(r->allocate(r,actor));
    }
    /** Called after a resource change while the transaction holds the dispatch lock. */
    void matchWaitingRequests() { dispatchWaiting("Automatic dispatch"); }
    public void dispatchQueue(AppUser actor) { lock();dispatchWaiting(actor.name); }
    public EmergencyRequest transition(Long id,Status next,AppUser actor) {
        lock(); EmergencyRequest r=accessible(id,actor);
        if(r.status.terminal()) throw bad("This request is already closed");
        if(next==Status.CANCELLED) {
            if(actor.role!=Role.ADMIN && actor.role!=Role.USER) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Contact the dispatcher to cancel this job");
            if(actor.role==Role.USER && (r.status==Status.AT_SCENE || r.status==Status.TRANSPORTING))
                throw bad("The crew is already providing care. Contact your dispatcher.");
            if(r.status==Status.TRANSPORTING) throw bad("A transporting request must be completed by the crew or dispatcher");
            if(r.hospitalId!=null) hospitals.findById(r.hospitalId).ifPresent(h->h.availableBeds++);
        } else {
            if(actor.role!=Role.ADMIN && actor.role!=Role.DRIVER) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Only the assigned driver or dispatcher may advance a trip");
            Status expected=switch(r.status) {
                case ASSIGNED -> Status.ACCEPTED;
                case ACCEPTED -> Status.EN_ROUTE;
                case EN_ROUTE -> Status.AT_SCENE;
                case AT_SCENE -> Status.TRANSPORTING;
                case TRANSPORTING -> Status.COMPLETED;
                default -> null;
            };
            if(next!=expected) throw bad("Invalid transition from "+r.status+" to "+next);
        }
        r.status=next;r.updatedAt=Instant.now();event(r,actor.name,"Status changed to "+next.name().replace('_',' ')+".");
        if(next.terminal() && r.ambulanceId!=null) {
            ambulances.findById(r.ambulanceId).ifPresent(a->a.status=Availability.AVAILABLE);
            matchWaitingRequests();
        }
        return r;
    }
    public void ready(Long id,AppUser actor) {
        lock();EmergencyRequest r=accessible(id,actor);
        if(actor.role!=Role.HOSPITAL && actor.role!=Role.ADMIN) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Hospital access required");
        if(r.hospitalId==null || r.status.terminal()) throw bad("No active incoming admission");
        if(!r.hospitalReady) {r.hospitalReady=true;r.updatedAt=Instant.now();event(r,actor.name,"Hospital acknowledged the incoming patient and marked the team ready.");}
    }
    public Ambulance driverAmbulance(AppUser actor) {
        return ambulances.findByDriverId(actor.id).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"No ambulance is assigned to your driver account"));
    }
    public void location(Inputs.Location p,AppUser actor) {
        lock();Ambulance a=driverAmbulance(actor);a.latitude=p.latitude();a.longitude=p.longitude();a.locationUpdatedAt=Instant.now();
        if(a.status==Availability.AVAILABLE) matchWaitingRequests();
    }
    public void availability(Availability next,AppUser actor) {
        lock();Ambulance a=driverAmbulance(actor);
        if(a.status==Availability.ASSIGNED || next==Availability.ASSIGNED) throw bad("An assigned ambulance cannot change availability");
        if(next==Availability.AVAILABLE && !fresh(a)) throw bad("Share a recent location before going available");
        a.status=next;
        if(next==Availability.AVAILABLE) matchWaitingRequests();
    }
    public RoutingService.Route route(Long id,AppUser actor) {
        EmergencyRequest r=accessible(id,actor);
        if(r.status.terminal()) throw bad("Location tracking ended when this request closed");
        if(r.ambulanceId==null) throw bad("The request is waiting for an ambulance");
        Ambulance a=ambulances.findById(r.ambulanceId).orElseThrow();
        if(r.status==Status.TRANSPORTING) {
            Hospital h=hospitals.findById(r.hospitalId).orElseThrow();
            return routing.route(a.latitude,a.longitude,h.latitude,h.longitude);
        }
        return routing.route(a.latitude,a.longitude,r.latitude,r.longitude);
    }
}
