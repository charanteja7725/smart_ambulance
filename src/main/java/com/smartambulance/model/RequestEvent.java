package com.smartambulance.model;

import jakarta.persistence.*;

@Entity
@Table(name="request_event")
public class RequestEvent {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) public Long id;
    @Column(nullable=false) public Long requestId;
    @Column(nullable=false, length=100) public String actor;
    @Column(nullable=false, length=400) public String message;
    @Column(nullable=false) @org.hibernate.annotations.JdbcTypeCode(org.hibernate.type.SqlTypes.TIMESTAMP) public java.time.Instant occurredAt;
}
