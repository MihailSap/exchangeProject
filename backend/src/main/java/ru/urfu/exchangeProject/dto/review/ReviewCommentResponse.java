package ru.urfu.exchangeProject.dto.review;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.time.Instant;

public record ReviewCommentResponse(
        long id,
        @JsonProperty("author_id")
        long authorId,
        @JsonProperty("review_id")
        long reviewId,
        String text,
        Instant createdAt
) {
}
