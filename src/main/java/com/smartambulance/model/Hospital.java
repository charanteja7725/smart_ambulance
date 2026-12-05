package com.smartambulance.model;

import jakarta.persistence.*;

@Entity
@Table(name="hospital")
public class Hospital {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) public Long id;
    @Column(nullable=false, length=140) public String name;
    @Column(nullable=false, length=240) public String address;
    @Column(nullable=false) public double latitude;
    @Column(nullable=false) public double longitude;
    @Column(nullable=false) public int availableBeds;
    @Column(nullable=false) public boolean accepting = true;
    @Version public long version;
}
