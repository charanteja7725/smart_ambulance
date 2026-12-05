package com.smartambulance.repository;

import com.smartambulance.model.Hospital;
import org.springframework.data.jpa.repository.JpaRepository;

public interface HospitalRepository extends JpaRepository<Hospital, Long> {
    java.util.List<Hospital> findAllByOrderByNameAsc();
}
