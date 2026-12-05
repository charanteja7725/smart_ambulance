package com.smartambulance.controller;

import com.smartambulance.service.AccountService;
import com.smartambulance.service.RoutingService;
import com.smartambulance.model.Types.Role;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class AuthController {
    private final AccountService accounts;
    private final RoutingService routing;
    @Value("${app.demo:false}") private boolean demo;
    @Value("${app.hosted-demo:false}") private boolean hostedDemo;
    public AuthController(AccountService accounts, RoutingService routing) { this.accounts=accounts; this.routing=routing; }
    @GetMapping("/auth/csrf") public Map<String,String> csrf(CsrfToken token) { return Map.of("token",token.getToken(),"headerName",token.getHeaderName()); }
    @GetMapping("/auth/me") public AccountService.UserView me(Authentication auth) { return accounts.view(accounts.current(auth)); }
    @PostMapping("/auth/register") @ResponseStatus(org.springframework.http.HttpStatus.CREATED)
    public AccountService.UserView register(@Valid @RequestBody Inputs.Registration input) {
        return accounts.view(accounts.create(input.name(),input.email(),input.password(),Role.USER,null));
    }
    @GetMapping("/config") public Map<String,Object> config() {
        return Map.of("demo",demo,"hostedDemo",hostedDemo,"routingConfigured",routing.isConfigured(),"pollIntervalMs",5000,
            "defaultLatitude",14.9132,"defaultLongitude",79.9929,
            "projectNotice","Academic prototype. Requests here do not contact a real emergency service.");
    }
}
