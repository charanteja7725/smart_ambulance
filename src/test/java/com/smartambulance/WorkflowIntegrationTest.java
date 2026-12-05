package com.smartambulance;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartambulance.controller.Inputs;
import com.smartambulance.model.*;
import com.smartambulance.model.Types.*;
import com.smartambulance.repository.*;
import com.smartambulance.service.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.web.context.WebServerInitializedEvent;
import org.springframework.context.ApplicationListener;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(WorkflowIntegrationTest.StartupProbe.class)
class WorkflowIntegrationTest {
    static class StartupProbe implements ApplicationListener<WebServerInitializedEvent> {
        boolean accountsReady;

        @Override public void onApplicationEvent(WebServerInitializedEvent event) {
            JdbcTemplate jdbc=event.getApplicationContext().getBean(JdbcTemplate.class);
            Long count=jdbc.queryForObject("SELECT COUNT(*) FROM app_user",Long.class);
            accountsReady=count!=null && count>0;
        }
    }
    @Autowired StartupProbe startup;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired AccountService accounts;
    @Autowired DispatchService dispatch;
    @Autowired OperationsService operations;
    @Autowired AppUserRepository users;
    @Autowired HospitalRepository hospitals;
    @Autowired AmbulanceRepository ambulances;
    @Autowired EmergencyRequestRepository requests;
    AppUser caller,other,driver,hospitalUser,admin;
    Hospital hospital;
    Ambulance ambulance;
    @BeforeEach void setup() {
        for(String table:List.of("request_event","emergency_request","ambulance","app_user","hospital"))jdbc.update("DELETE FROM "+table);
        hospital=new Hospital();hospital.name="Test hospital";hospital.address="Test address";hospital.latitude=14.917;hospital.longitude=79.993;hospital.availableBeds=2;hospitals.save(hospital);
        caller=account("caller",Role.USER,null);other=account("other",Role.USER,null);driver=account("driver",Role.DRIVER,null);
        hospitalUser=account("hospital",Role.HOSPITAL,hospital.id);admin=account("admin",Role.ADMIN,null);
        ambulance=new Ambulance();ambulance.code="TEST-1";ambulance.vehicleType="BASIC";ambulance.driverId=driver.id;
        ambulance.latitude=14.914;ambulance.longitude=79.992;ambulance.locationUpdatedAt=Instant.now();ambulance.status=Availability.AVAILABLE;
        ambulances.save(ambulance);
    }
    private AppUser account(String name,Role role,Long hospitalId) {
        // Hashing itself is covered by real registration/login; reuse one hash to keep the test suite fast.
        AppUser u=new AppUser();u.name=name;u.email=name+"@test.local";u.passwordHash="$2a$12$testFixtureHashNotUsedForAuthentication";u.role=role;u.hospitalId=hospitalId;return users.save(u);
    }
    private Inputs.Request input() {return new Inputs.Request(UUID.randomUUID().toString(),"Fictional Patient","9999999999","Test pickup","Test notes",Urgency.URGENT,14.9128,79.9927);}
    private EmergencyRequest create() {return dispatch.create(input(),caller);}
    @Test void initialAccountsAreCommittedBeforeTheServerAcceptsConnections() {
        assertThat(startup.accountsReady).isTrue();
    }
    @Test void fullWorkflowReservesBedAndReleasesAmbulance() throws Exception {
        EmergencyRequest r=create();assertThat(r.status).isEqualTo(Status.ASSIGNED);
        assertThat(hospitals.findById(hospital.id).orElseThrow().availableBeds).isEqualTo(1);
        mvc.perform(get("/api/requests/"+r.id).with(user(hospitalUser.email).roles("HOSPITAL")))
            .andExpect(status().isOk()).andExpect(jsonPath("$.request.patientName").value("Fictional Patient"));
        mvc.perform(post("/api/requests/"+r.id+"/ready").with(user(hospitalUser.email).roles("HOSPITAL")).with(csrf())).andExpect(status().isOk());
        for(Status s:List.of(Status.ACCEPTED,Status.EN_ROUTE,Status.AT_SCENE,Status.TRANSPORTING,Status.COMPLETED)) {
            mvc.perform(post("/api/requests/"+r.id+"/status").with(user(driver.email).roles("DRIVER")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("status",s))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value(s.name()));
        }
        assertThat(ambulances.findById(ambulance.id).orElseThrow().status).isEqualTo(Availability.AVAILABLE);
        assertThat(hospitals.findById(hospital.id).orElseThrow().availableBeds).isEqualTo(1);
        assertThat(requests.findById(r.id).orElseThrow().hospitalReady).isTrue();
        mvc.perform(get("/api/requests/"+r.id).with(user(caller.email).roles("USER")))
            .andExpect(jsonPath("$.events.length()").value(8));
        mvc.perform(get("/api/requests/"+r.id+"/route").with(user(caller.email).roles("USER")))
            .andExpect(status().isConflict());
    }
    @Test void otherUserCannotReadOrChangeRequestOrSeeItsLocation() throws Exception {
        EmergencyRequest r=create();
        mvc.perform(get("/api/requests/"+r.id).with(user(other.email).roles("USER"))).andExpect(status().isNotFound());
        mvc.perform(get("/api/requests/"+r.id+"/route").with(user(other.email).roles("USER"))).andExpect(status().isNotFound());
        mvc.perform(post("/api/requests/"+r.id+"/status").with(user(other.email).roles("USER")).with(csrf())
            .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"CANCELLED\"}")).andExpect(status().isNotFound());
        mvc.perform(get("/api/dashboard").with(user(other.email).roles("USER"))).andExpect(jsonPath("$.requests").isEmpty()).andExpect(jsonPath("$.ambulances").isEmpty());
    }
    @Test void unassignedDriverAndUnrelatedHospitalCannotAccessPatient() throws Exception {
        EmergencyRequest r=create();AppUser outsiderDriver=account("outsider-driver",Role.DRIVER,null);
        Hospital second=new Hospital();second.name="Second";second.address="Other";second.latitude=14.9;second.longitude=79.99;hospitals.save(second);
        AppUser outsiderHospital=account("outsider-hospital",Role.HOSPITAL,second.id);
        for(AppUser actor:List.of(outsiderDriver,outsiderHospital))mvc.perform(get("/api/requests/"+r.id).with(user(actor.email).roles(actor.role.name()))).andExpect(status().isNotFound());
    }
    @Test void duplicateSubmissionIsIdempotent() {
        Inputs.Request input=input();var one=dispatch.create(input,caller);var two=dispatch.create(input,caller);
        assertThat(one.id).isEqualTo(two.id);assertThat(requests.count()).isEqualTo(1);
        assertThat(hospitals.findById(hospital.id).orElseThrow().availableBeds).isEqualTo(1);
    }
    @Test void aUserCannotCreateMultipleActiveRequests() throws Exception {
        create();mvc.perform(post("/api/requests").with(user(caller.email).roles("USER")).with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(input()))).andExpect(status().isConflict());
    }
    @Test void simultaneousRequestsCannotClaimSameAmbulance() throws Exception {
        ExecutorService pool=Executors.newFixedThreadPool(2);
        try {var jobs=pool.invokeAll(List.of(()->dispatch.create(input(),caller),()->dispatch.create(input(),other)));
            for(var job:jobs)job.get(20,TimeUnit.SECONDS);
            assertThat(requests.findByStatus(Status.ASSIGNED)).hasSize(1);assertThat(requests.findByStatus(Status.REQUESTED)).hasSize(1);
            assertThat(hospitals.findById(hospital.id).orElseThrow().availableBeds).isEqualTo(1);
        } finally {pool.shutdownNow();}
    }
    @Test void unavailableResourcesLeaveRequestQueued() {
        hospital.availableBeds=0;hospitals.save(hospital);EmergencyRequest r=create();
        assertThat(r.status).isEqualTo(Status.REQUESTED);assertThat(r.ambulanceId).isNull();assertThat(r.dispatchReason).contains("hospital");
    }
    @Test void staleGpsDoesNotDispatch() {
        ambulance.locationUpdatedAt=Instant.now().minusSeconds(3600);ambulances.save(ambulance);
        assertThat(create().status).isEqualTo(Status.REQUESTED);
    }
    @Test void cancellationReturnsBedAndVehicleExactlyOnce() {
        EmergencyRequest r=create();dispatch.transition(r.id,Status.CANCELLED,caller);
        assertThat(hospitals.findById(hospital.id).orElseThrow().availableBeds).isEqualTo(2);
        assertThat(ambulances.findById(ambulance.id).orElseThrow().status).isEqualTo(Availability.AVAILABLE);
        assertThatThrownBy(()->dispatch.transition(r.id,Status.CANCELLED,caller)).hasMessageContaining("already closed");
    }
    @Test void waitingQueueUsesUrgencyThenArrival() {
        ambulance.status=Availability.OFFLINE;ambulance=ambulances.save(ambulance);
        var routine=input();var first=dispatch.create(new Inputs.Request(routine.clientToken(),routine.patientName(),routine.phone(),routine.address(),routine.notes(),Urgency.ROUTINE,routine.latitude(),routine.longitude()),caller);
        var critical=input();var second=dispatch.create(new Inputs.Request(critical.clientToken(),critical.patientName(),critical.phone(),critical.address(),critical.notes(),Urgency.CRITICAL,critical.latitude(),critical.longitude()),other);
        dispatch.availability(Availability.AVAILABLE,driver);
        assertThat(requests.findById(second.id).orElseThrow().status).isEqualTo(Status.ASSIGNED);
        assertThat(requests.findById(first.id).orElseThrow().status).isEqualTo(Status.REQUESTED);
    }
    @Test void reopeningAdmissionsReservesTheBedForTheWaitingRequest() {
        operations.capacity(new Inputs.Capacity(0,false),hospitalUser);
        EmergencyRequest waiting=create();
        assertThat(waiting.status).isEqualTo(Status.REQUESTED);
        operations.capacity(new Inputs.Capacity(1,true),hospitalUser);
        assertThat(requests.findById(waiting.id).orElseThrow().status).isEqualTo(Status.ASSIGNED);
        assertThat(hospitals.findById(hospital.id).orElseThrow().availableBeds).isZero();
    }
    @Test void releasedVehicleServesNextCallerAndStopsSharingWithPreviousCaller() throws Exception {
        EmergencyRequest first=create();
        EmergencyRequest waiting=dispatch.create(input(),other);
        assertThat(waiting.status).isEqualTo(Status.REQUESTED);
        dispatch.transition(first.id,Status.CANCELLED,caller);
        EmergencyRequest assigned=requests.findById(waiting.id).orElseThrow();
        assertThat(assigned.status).isEqualTo(Status.ASSIGNED);
        assertThat(assigned.ambulanceId).isEqualTo(first.ambulanceId);
        mvc.perform(get("/api/requests/"+first.id+"/route").with(user(caller.email).roles("USER")))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.points").doesNotExist());
        mvc.perform(get("/api/dashboard").with(user(caller.email).roles("USER")))
            .andExpect(jsonPath("$.ambulances").isEmpty());
        mvc.perform(get("/api/requests/"+waiting.id).with(user(other.email).roles("USER")))
            .andExpect(jsonPath("$.events[1].actor").value("Automatic dispatch"));
    }
    @Test void invalidTransitionsAndUserAdvancementAreRejected() throws Exception {
        EmergencyRequest r=create();
        mvc.perform(post("/api/requests/"+r.id+"/status").with(user(driver.email).roles("DRIVER")).with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"status\":\"COMPLETED\"}")).andExpect(status().isConflict());
        mvc.perform(post("/api/requests/"+r.id+"/status").with(user(caller.email).roles("USER")).with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"status\":\"ACCEPTED\"}")).andExpect(status().isForbidden());
    }
    @Test void csrfAndRoleBoundariesAreEnforced() throws Exception {
        mvc.perform(post("/api/requests").with(user(caller.email).roles("USER")).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(input()))).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/users").with(user(caller.email).roles("USER"))).andExpect(status().isForbidden());
        mvc.perform(get("/api/dashboard")).andExpect(status().isUnauthorized());
        mvc.perform(put("/api/driver/location").with(user(caller.email).roles("USER")).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"latitude\":0,\"longitude\":0}")).andExpect(status().isForbidden());
    }
    @Test void registrationCannotGrantAdminAndRealLoginWorks() throws Exception {
        mvc.perform(post("/api/auth/register").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"name\":\"New\",\"email\":\"new@test.local\",\"password\":\"SecurePass123!\",\"role\":\"ADMIN\"}")).andExpect(status().isBadRequest());
        mvc.perform(post("/api/auth/register").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"name\":\"New\",\"email\":\"new@test.local\",\"password\":\"SecurePass123!\"}"))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.role").value("USER")).andExpect(jsonPath("$.passwordHash").doesNotExist());
        mvc.perform(post("/api/auth/login").with(csrf()).param("email","new@test.local").param("password","SecurePass123!")).andExpect(status().isOk());
        assertThat(users.findByEmail("new@test.local").orElseThrow().passwordHash).doesNotContain("SecurePass");
    }
    @Test void invalidCoordinatesAndNegativeBedsAreRejected() throws Exception {
        mvc.perform(put("/api/driver/location").with(user(driver.email).roles("DRIVER")).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"latitude\":91,\"longitude\":0}")).andExpect(status().isBadRequest());
        mvc.perform(put("/api/hospital/capacity").with(user(hospitalUser.email).roles("HOSPITAL")).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"availableBeds\":-1,\"accepting\":true}")).andExpect(status().isBadRequest());
    }
    @Test void disabledAccountCannotReuseExistingSession() throws Exception {
        operations.enable(other.id,false,admin);
        mvc.perform(get("/api/dashboard").with(user(other.email).roles("USER"))).andExpect(status().isUnauthorized());
    }
    @Test void assignedDriverCannotGoOfflineOrBeDisabled() throws Exception {
        create();mvc.perform(put("/api/driver/availability").with(user(driver.email).roles("DRIVER")).with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"status\":\"OFFLINE\"}")).andExpect(status().isConflict());
        assertThatThrownBy(()->operations.enable(driver.id,false,admin)).hasMessageContaining("active trip");
    }
    @Test void routingWithoutKeyIsExplicitlyAnEstimate() {
        RoutingService routing=new RoutingService(org.springframework.web.client.RestClient.builder(),"");
        assertThat(RoutingService.distance(0,0,0,1)).isBetween(111.0,111.3);
        var estimate=routing.route(14.91,79.99,14.92,79.99);
        assertThat(estimate.trafficAware()).isFalse();assertThat(estimate.source()).isEqualTo("DISTANCE_ESTIMATE");assertThat(estimate.points()).hasSize(2);
    }
    @Test void replacingDriverDoesNotExposePreviousPatientHistory() throws Exception {
        EmergencyRequest r=create();dispatch.transition(r.id,Status.CANCELLED,caller);
        AppUser replacement=account("replacement",Role.DRIVER,null);
        operations.ambulance(ambulance.id,new Inputs.AmbulanceInput(ambulance.code,"BASIC",replacement.id,14.914,79.992));
        mvc.perform(get("/api/requests/"+r.id).with(user(replacement.email).roles("DRIVER"))).andExpect(status().isNotFound());
        mvc.perform(get("/api/requests/"+r.id).with(user(driver.email).roles("DRIVER"))).andExpect(status().isOk());
    }
}
