package ru.urfu.exchangeProject.repository;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import ru.urfu.exchangeProject.model.complaint.Complaint;
import ru.urfu.exchangeProject.model.complaint.ComplaintReason;
import ru.urfu.exchangeProject.model.complaint.ComplaintStatus;
import ru.urfu.exchangeProject.model.complaint.ComplaintTargetType;
import ru.urfu.exchangeProject.model.user.User;

import java.time.Instant;

@Repository
public interface ComplaintRepository extends JpaRepository<Complaint, Long> {
    boolean existsByReasonAndTargetTypeAndTargetLot_Id(
            ComplaintReason reason,
            ComplaintTargetType targetType,
            Long targetLotId
    );

    boolean existsByReasonAndCustomReasonAndTargetTypeAndTargetLot_Id(
            ComplaintReason reason,
            String customReason,
            ComplaintTargetType targetType,
            Long targetLotId
    );

    boolean existsByReasonAndTargetTypeAndTargetUser_Id(
            ComplaintReason reason,
            ComplaintTargetType targetType,
            Long targetUserId
    );

    boolean existsByReasonAndCustomReasonAndTargetTypeAndTargetUser_Id(
            ComplaintReason reason,
            String customReason,
            ComplaintTargetType targetType,
            Long targetUserId
    );

    long countByAuthorAndCreatedAtGreaterThanEqual(User author, Instant createdAt);

    Page<Complaint> findAllByStatus(ComplaintStatus status, Pageable pageable);
}
