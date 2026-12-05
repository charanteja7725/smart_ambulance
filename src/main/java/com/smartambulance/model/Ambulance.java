package com.smartambulance.model;

import jakarta.persistence.*;

@Entity
@Table(name="ambulance")
public class Ambulance {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) public Long id;
    @Column(nullable=false, unique=true, length=40) public String code;
    @Column(nullable=false, length=40) public String vehicleType;
    @Column(nullable=false, unique=true) public Long driverId;
    @Column(nullable=false) public double latitude;
    @Column(nullable=false) public double longitude;
    @Enumerated(EnumType.STRING) @Column(nullable=false, length=20) public Types.Availability status;
    @Column(nullable=false) @org.hibernate.annotations.JdbcTypeCode(org.hibernate.type.SqlTypes.TIMESTAMP) public java.time.Instant locationUpdatedAt;
    @Version public long version;
}
