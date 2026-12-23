package ru.urfu.exchangeProject.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import ru.urfu.exchangeProject.model.moderation.ModerationDecision;
import java.time.Instant;

public interface ModerationDecisionRepository extends JpaRepository<ModerationDecision, Long>, JpaSpecificationExecutor<ModerationDecision> {
    void deleteByCreatedAtBefore(Instant before);
}
