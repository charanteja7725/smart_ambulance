package com.smartambulance.repository;

import com.smartambulance.model.EmergencyRequest;
import com.smartambulance.model.Types.Status;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface EmergencyRequestRepository extends JpaRepository<EmergencyRequest, Long> {
    Optional<EmergencyRequest> findByRequesterIdAndClientToken(Long requesterId, String token);
    List<EmergencyRequest> findAllByOrderByCreatedAtDesc();
    List<EmergencyRequest> findByRequesterIdOrderByCreatedAtDesc(Long requesterId);
    List<EmergencyRequest> findByDriverIdOrderByCreatedAtDesc(Long driverId);
    List<EmergencyRequest> findByHospitalIdOrderByCreatedAtDesc(Long hospitalId);
    List<EmergencyRequest> findByStatus(Status status);
    boolean existsByRequesterIdAndStatusNotIn(Long requesterId, Collection<Status> statuses);
}
