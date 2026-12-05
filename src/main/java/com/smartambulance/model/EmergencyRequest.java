package com.smartambulance.model;

import jakarta.persistence.*;

@Entity
@Table(name="emergency_request")
public class EmergencyRequest {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) public Long id;
    @Column(nullable=false, length=36) public String clientToken;
    @Column(nullable=false) public Long requesterId;
    @Column(nullable=false, length=100) public String patientName;
    @Column(nullable=false, length=24) public String phone;
    @Column(nullable=false, length=240) public String address;
    @Column(nullable=false, length=1500) public String notes;
    @Enumerated(EnumType.STRING) @Column(nullable=false, length=20) public Types.Urgency urgency;
    @Column(nullable=false) public double latitude;
    @Column(nullable=false) public double longitude;
    @Enumerated(EnumType.STRING) @Column(nullable=false, length=24) public Types.Status status;
    public Long ambulanceId;
    public Long driverId;
    public Long hospitalId;
    public Integer etaMinutes;
    public Double distanceKm;
    @Column(length=80) public String routeSource;
    @Column(length=400) public String dispatchReason;
    @Column(nullable=false) public boolean hospitalReady;
    @Column(nullable=false) @org.hibernate.annotations.JdbcTypeCode(org.hibernate.type.SqlTypes.TIMESTAMP) public java.time.Instant createdAt;
    @Column(nullable=false) @org.hibernate.annotations.JdbcTypeCode(org.hibernate.type.SqlTypes.TIMESTAMP) public java.time.Instant updatedAt;
    @Version public long version;
}
