package com.smartambulance.service;

import com.smartambulance.controller.Inputs;
import com.smartambulance.model.*;
import com.smartambulance.model.Types.*;
import com.smartambulance.repository.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.time.Instant;
import java.util.*;

@Service
@Transactional
public class OperationsService {
    private final AppUserRepository users;
    private final HospitalRepository hospitals;
    private final AmbulanceRepository ambulances;
    private final EmergencyRequestRepository requests;
    private final RequestEventRepository events;
    private final DispatchService dispatch;
    private final AccountService accounts;
    public OperationsService(AppUserRepository users,HospitalRepository hospitals,AmbulanceRepository ambulances,
        EmergencyRequestRepository requests,RequestEventRepository events,DispatchService dispatch,AccountService accounts) {
        this.users=users;this.hospitals=hospitals;this.ambulances=ambulances;this.requests=requests;
        this.events=events;this.dispatch=dispatch;this.accounts=accounts;
    }
    public record RequestView(Long id,String patientName,String phone,String address,String notes,Urgency urgency,
        double latitude,double longitude,Status status,Long ambulanceId,String ambulanceCode,Long hospitalId,String hospitalName,
        Integer etaMinutes,Double distanceKm,String routeSource,String dispatchReason,boolean hospitalReady,
        Instant createdAt,Instant updatedAt) {}
    public record FleetView(Long id,String code,String vehicleType,Long driverId,String driverName,double latitude,
        double longitude,Availability status,Instant locationUpdatedAt) {}
    public RequestView view(EmergencyRequest r) {
        return new RequestView(r.id,r.patientName,r.phone,r.address,r.notes,r.urgency,r.latitude,r.longitude,r.status,r.ambulanceId,
            r.ambulanceId==null?null:ambulances.findById(r.ambulanceId).map(a->a.code).orElse(null),r.hospitalId,
            r.hospitalId==null?null:hospitals.findById(r.hospitalId).map(h->h.name).orElse(null),
            r.etaMinutes,r.distanceKm,r.routeSource,r.dispatchReason,r.hospitalReady,r.createdAt,r.updatedAt);
    }
    public FleetView fleetView(Ambulance a) {
        return new FleetView(a.id,a.code,a.vehicleType,a.driverId,users.findById(a.driverId).map(u->u.name).orElse("Unassigned"),
            a.latitude,a.longitude,a.status,a.locationUpdatedAt);
    }
    @Transactional(readOnly=true)
    public Map<String,Object> snapshot(AppUser actor) {
        List<EmergencyRequest> visible=switch(actor.role) {
            case ADMIN -> requests.findAllByOrderByCreatedAtDesc();
            case USER -> requests.findByRequesterIdOrderByCreatedAtDesc(actor.id);
            case DRIVER -> requests.findByDriverIdOrderByCreatedAtDesc(actor.id);
            case HOSPITAL -> actor.hospitalId==null ? List.of() : requests.findByHospitalIdOrderByCreatedAtDesc(actor.hospitalId);
        };
        Set<Long> activeIds=new HashSet<>();visible.stream().filter(r->!r.status.terminal()).forEach(r->activeIds.add(r.ambulanceId));
        var fleet=ambulances.findAllByOrderByCodeAsc().stream()
            .filter(a->actor.role==Role.ADMIN || (actor.role==Role.DRIVER && a.driverId.equals(actor.id)) || activeIds.contains(a.id))
            .map(this::fleetView).toList();
        return Map.of("user",accounts.view(actor),"requests",visible.stream().map(this::view).toList(),
            "ambulances",fleet,"hospitals",hospitals.findAllByOrderByNameAsc(),"serverTime",Instant.now());
    }
    @Transactional(readOnly=true)
    public Map<String,Object> detail(Long id,AppUser actor) {
        return Map.of("request",view(dispatch.accessible(id,actor)),"events",events.findByRequestIdOrderByOccurredAtAscIdAsc(id));
    }
    public Hospital hospital(Long id,Inputs.HospitalInput input) {
        dispatch.lock();Hospital h=id==null?new Hospital():hospitals.findById(id).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"Hospital not found"));
        h.name=input.name().strip();h.address=input.address().strip();h.latitude=input.latitude();h.longitude=input.longitude();
        h.availableBeds=input.availableBeds();h.accepting=input.accepting();h=hospitals.save(h);
        if(h.accepting && h.availableBeds>0) dispatch.matchWaitingRequests();
        return h;
    }
    public void capacity(Inputs.Capacity input,AppUser actor) {
        dispatch.lock();Hospital h=hospitals.findById(actor.hospitalId).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"Hospital not found"));
        h.availableBeds=input.availableBeds();h.accepting=input.accepting();
        if(h.accepting && h.availableBeds>0) dispatch.matchWaitingRequests();
    }
    public Ambulance ambulance(Long id,Inputs.AmbulanceInput input) {
        dispatch.lock();AppUser driver=users.findById(input.driverId()).filter(u->u.role==Role.DRIVER && u.enabled)
            .orElseThrow(()->new ResponseStatusException(HttpStatus.BAD_REQUEST,"Choose an active driver account"));
        Ambulance a=id==null?new Ambulance():ambulances.findById(id).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"Ambulance not found"));
        if(a.status==Availability.ASSIGNED) throw new ResponseStatusException(HttpStatus.CONFLICT,"Complete the assigned trip before editing this ambulance");
        a.code=input.code().strip();a.vehicleType=input.vehicleType();a.driverId=driver.id;
        a.latitude=input.latitude();a.longitude=input.longitude();a.locationUpdatedAt=Instant.now();
        if(id==null) a.status=Availability.OFFLINE;
        a=ambulances.save(a);
        if(a.status==Availability.AVAILABLE) dispatch.matchWaitingRequests();
        return a;
    }
    public void enable(Long id,boolean enabled,AppUser actor) {
        dispatch.lock();AppUser user=users.findById(id).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"Account not found"));
        if(id.equals(actor.id) && !enabled) throw new ResponseStatusException(HttpStatus.CONFLICT,"You cannot disable your own account");
        if(!enabled && user.role==Role.DRIVER && ambulances.findByDriverId(id).map(a->a.status==Availability.ASSIGNED).orElse(false))
            throw new ResponseStatusException(HttpStatus.CONFLICT,"Complete the driver's active trip first");
        user.enabled=enabled;
        if(!enabled && user.role==Role.DRIVER) ambulances.findByDriverId(id).ifPresent(a->a.status=Availability.OFFLINE);
    }
    @Transactional(readOnly=true)
    public List<AccountService.UserView> accounts() { return users.findAllByOrderByIdAsc().stream().map(accounts::view).toList(); }
}
