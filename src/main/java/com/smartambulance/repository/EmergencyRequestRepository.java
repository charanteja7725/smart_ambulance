package com.smartambulance.repository;

import com.smartambulance.model.EmergencyRequest;
import org.springframework.data.jpa.repository.JpaRepository;

public interface EmergencyRequestRepository extends JpaRepository<EmergencyRequest, Long> {
    java.util.Optional<EmergencyRequest> findByRequesterIdAndClientToken(Long requesterId, String token);
    java.util.List<EmergencyRequest> findAllByOrderByCreatedAtDesc();
    java.util.List<EmergencyRequest> findByStatus(com.smartambulance.model.Types.Status status);
    boolean existsByHospitalIdAndStatusIn(Long hospitalId, java.util.Collection<com.smartambulance.model.Types.Status> statuses);
}
