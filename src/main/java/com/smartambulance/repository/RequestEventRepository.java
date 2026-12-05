package com.smartambulance.repository;

import com.smartambulance.model.RequestEvent;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RequestEventRepository extends JpaRepository<RequestEvent, Long> {
    java.util.List<RequestEvent> findByRequestIdOrderByOccurredAtAscIdAsc(Long requestId);
}
