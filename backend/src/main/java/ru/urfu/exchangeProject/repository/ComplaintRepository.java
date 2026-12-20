
package ru.urfu.exchangeProject.repository;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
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

    boolean existsByAuthorAndReasonAndTargetTypeAndTargetLot_IdAndStatus(
            User author,
            ComplaintReason reason,
            ComplaintTargetType targetType,
            Long targetLotId,
            ComplaintStatus status
    );

    boolean existsByAuthorAndReasonAndCustomReasonAndTargetTypeAndTargetLot_IdAndStatus(
            User author,
            ComplaintReason reason,
            String customReason,
            ComplaintTargetType targetType,
            Long targetLotId,
            ComplaintStatus status
    );

    boolean existsByAuthorAndReasonAndTargetTypeAndTargetUser_IdAndStatus(
            User author,
            ComplaintReason reason,
            ComplaintTargetType targetType,
            Long targetUserId,
            ComplaintStatus status
    );

    boolean existsByAuthorAndReasonAndCustomReasonAndTargetTypeAndTargetUser_IdAndStatus(
            User author,
            ComplaintReason reason,
            String customReason,
            ComplaintTargetType targetType,
            Long targetUserId,
            ComplaintStatus status
    );

    boolean existsByAuthorAndReasonAndCustomReasonAndTargetTypeAndTargetMessage_IdAndStatus(
            User author,
            ComplaintReason reason,
            String customReason,
            ComplaintTargetType targetType,
            Long targetId,
            ComplaintStatus complaintStatus
    );

    boolean existsByAuthorAndReasonAndTargetTypeAndTargetMessage_IdAndStatus(
            User author,
            ComplaintReason reason,
            ComplaintTargetType targetType,
            Long targetId,
            ComplaintStatus complaintStatus
    );

    long countByAuthorAndCreatedAtGreaterThanEqual(User author, Instant createdAt);

    @EntityGraph(attributePaths = {
            "author",
            "moderator",
            "targetLot",
            "targetLot.user",
            "targetUser",
            "targetMessage",
            "targetMessage.sender",
            "targetMessage.chat",
            "targetMessage.chat.initiator",
            "targetMessage.chat.recipient",
            "targetMessage.chat.lot",
            "targetMessage.chat.lot.user"
    })
    Page<Complaint> findAllByStatus(ComplaintStatus status, Pageable pageable);

    @Override
    @EntityGraph(attributePaths = {
            "author",
            "moderator",
            "targetLot",
            "targetLot.user",
            "targetUser",
            "targetMessage",
            "targetMessage.sender",
            "targetMessage.chat",
            "targetMessage.chat.initiator",
            "targetMessage.chat.recipient",
            "targetMessage.chat.lot",
            "targetMessage.chat.lot.user"
    })
    Page<Complaint> findAll(Pageable pageable);


}
