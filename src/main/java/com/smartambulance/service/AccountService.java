package com.smartambulance.service;

import com.smartambulance.model.AppUser;
import com.smartambulance.model.Types.Role;
import com.smartambulance.repository.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

@Service
public class AccountService {
    private final AppUserRepository users;
    private final HospitalRepository hospitals;
    private final PasswordEncoder encoder;
    public AccountService(AppUserRepository users, HospitalRepository hospitals, PasswordEncoder encoder) {
        this.users=users; this.hospitals=hospitals; this.encoder=encoder;
    }
    public record UserView(Long id, String name, String email, Role role, Long hospitalId, boolean enabled) {}
    public UserView view(AppUser u) { return new UserView(u.id,u.name,u.email,u.role,u.hospitalId,u.enabled); }
    public AppUser current(Authentication auth) {
        if(auth==null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Please sign in");
        return users.findByEmail(auth.getName().toLowerCase(Locale.ROOT)).filter(u->u.enabled)
            .orElseThrow(()->new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Please sign in again"));
    }
    @Transactional
    public AppUser create(String name,String email,String password,Role role,Long hospitalId) {
        email=email.strip().toLowerCase(Locale.ROOT);
        if(users.existsByEmail(email)) throw new ResponseStatusException(HttpStatus.CONFLICT,"Email is already registered");
        if(password.getBytes(StandardCharsets.UTF_8).length>72)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Password must be at most 72 UTF-8 bytes");
        if(role==Role.HOSPITAL && (hospitalId==null || !hospitals.existsById(hospitalId)))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Choose a valid hospital");
        AppUser u=new AppUser(); u.name=name.strip(); u.email=email; u.passwordHash=encoder.encode(password);
        u.role=role; u.hospitalId=role==Role.HOSPITAL?hospitalId:null;
        return users.save(u);
    }
}
