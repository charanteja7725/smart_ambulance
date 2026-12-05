package com.smartambulance.repository;

import com.smartambulance.model.Ambulance;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AmbulanceRepository extends JpaRepository<Ambulance, Long> {
    java.util.Optional<Ambulance> findByDriverId(Long driverId);
    java.util.List<Ambulance> findAllByOrderByCodeAsc();
}
