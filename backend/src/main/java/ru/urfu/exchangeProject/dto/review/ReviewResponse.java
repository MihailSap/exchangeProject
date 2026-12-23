package ru.urfu.exchangeProject.dto.review;

import java.time.Instant;

public record ReviewResponse(
        Long id,
        Long authorId,
        Long recipientId,
        Long lotId,
        Long offerId,
        Short rating,
        String text,
        Instant createdAt,
        Instant updatedAt,
        Instant lockedAt,
        String authorName,
        String recipientName,
        java.util.List<LotRef> lots,
        java.util.List<ReviewCommentResponse> comments
) {
    public record LotRef(Long id, String title) {}
}
