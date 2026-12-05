package com.smartambulance.model;

import jakarta.persistence.*;

@Entity
@Table(name="app_user")
public class AppUser {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) public Long id;
    @Column(nullable=false, length=100) public String name;
    @Column(nullable=false, unique=true, length=180) public String email;
    @Column(nullable=false, length=100) public String passwordHash;
    @Enumerated(EnumType.STRING) @Column(nullable=false, length=20) public Types.Role role;
    @Column(nullable=false) public boolean enabled = true;
    public Long hospitalId;
}
