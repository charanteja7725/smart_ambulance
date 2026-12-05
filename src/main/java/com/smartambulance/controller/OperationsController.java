package com.smartambulance.controller;

import com.smartambulance.service.*;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import java.util.*;

@RestController
@RequestMapping("/api")
public class OperationsController {
    private final AccountService accounts;
    private final OperationsService operations;
    private final DispatchService dispatch;
    public OperationsController(AccountService accounts,OperationsService operations,DispatchService dispatch) {
        this.accounts=accounts;this.operations=operations;this.dispatch=dispatch;
    }
    @GetMapping("/dashboard") public Map<String,Object> dashboard(Authentication auth) { return operations.snapshot(accounts.current(auth)); }
    @PostMapping("/requests") @PreAuthorize("hasAnyRole('USER','ADMIN')") @ResponseStatus(org.springframework.http.HttpStatus.CREATED)
    public OperationsService.RequestView create(@Valid @RequestBody Inputs.Request input,Authentication auth) {
        return operations.view(dispatch.create(input,accounts.current(auth)));
    }
    @GetMapping("/requests/{id}") public Map<String,Object> detail(@PathVariable Long id,Authentication auth) {return operations.detail(id,accounts.current(auth));}
    @PostMapping("/requests/{id}/status") public OperationsService.RequestView status(@PathVariable Long id,@Valid @RequestBody Inputs.StatusChange input,Authentication auth) {
        return operations.view(dispatch.transition(id,input.status(),accounts.current(auth)));
    }
    @PostMapping("/requests/{id}/ready") @PreAuthorize("hasAnyRole('HOSPITAL','ADMIN')")
    public void ready(@PathVariable Long id,Authentication auth) {dispatch.ready(id,accounts.current(auth));}
    @GetMapping("/requests/{id}/route") public RoutingService.Route route(@PathVariable Long id,Authentication auth) {return dispatch.route(id,accounts.current(auth));}
    @PostMapping("/admin/dispatch") @PreAuthorize("hasRole('ADMIN')")
    public void dispatch(Authentication auth) {dispatch.dispatchQueue(accounts.current(auth));}
    @PutMapping("/driver/location") @PreAuthorize("hasRole('DRIVER')")
    public void location(@Valid @RequestBody Inputs.Location input,Authentication auth) {dispatch.location(input,accounts.current(auth));}
    @PutMapping("/driver/availability") @PreAuthorize("hasRole('DRIVER')")
    public void availability(@Valid @RequestBody Inputs.AvailabilityChange input,Authentication auth) {dispatch.availability(input.status(),accounts.current(auth));}
    @PutMapping("/hospital/capacity") @PreAuthorize("hasRole('HOSPITAL')")
    public void capacity(@Valid @RequestBody Inputs.Capacity input,Authentication auth) {operations.capacity(input,accounts.current(auth));}
    @GetMapping("/admin/users") @PreAuthorize("hasRole('ADMIN')")
    public List<AccountService.UserView> users(Authentication auth) {accounts.current(auth);return operations.accounts();}
    @PostMapping("/admin/users") @PreAuthorize("hasRole('ADMIN')") @ResponseStatus(org.springframework.http.HttpStatus.CREATED)
    public AccountService.UserView user(@Valid @RequestBody Inputs.Account input,Authentication auth) {
        accounts.current(auth);return accounts.view(accounts.create(input.name(),input.email(),input.password(),input.role(),input.hospitalId()));
    }
    @PutMapping("/admin/users/{id}/enabled") @PreAuthorize("hasRole('ADMIN')")
    public void enabled(@PathVariable Long id,@RequestBody Inputs.Enabled input,Authentication auth) {operations.enable(id,input.enabled(),accounts.current(auth));}
    @PostMapping("/admin/hospitals") @PreAuthorize("hasRole('ADMIN')") @ResponseStatus(org.springframework.http.HttpStatus.CREATED)
    public Object hospital(@Valid @RequestBody Inputs.HospitalInput input,Authentication auth) {accounts.current(auth);return operations.hospital(null,input);}
    @PutMapping("/admin/hospitals/{id}") @PreAuthorize("hasRole('ADMIN')")
    public Object hospitalUpdate(@PathVariable Long id,@Valid @RequestBody Inputs.HospitalInput input,Authentication auth) {accounts.current(auth);return operations.hospital(id,input);}
    @PostMapping("/admin/ambulances") @PreAuthorize("hasRole('ADMIN')") @ResponseStatus(org.springframework.http.HttpStatus.CREATED)
    public Object ambulance(@Valid @RequestBody Inputs.AmbulanceInput input,Authentication auth) {accounts.current(auth);return operations.ambulance(null,input);}
    @PutMapping("/admin/ambulances/{id}") @PreAuthorize("hasRole('ADMIN')")
    public Object ambulanceUpdate(@PathVariable Long id,@Valid @RequestBody Inputs.AmbulanceInput input,Authentication auth) {accounts.current(auth);return operations.ambulance(id,input);}
}
