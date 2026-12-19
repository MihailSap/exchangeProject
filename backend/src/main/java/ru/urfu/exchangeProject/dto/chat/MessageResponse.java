package ru.urfu.exchangeProject.dto.chat;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.time.Instant;

public record MessageResponse(
    long id,
    @JsonProperty("sender_id")
    long senderId,
    String text,
    @JsonProperty("created_at")
    Instant createdAt
) {
}
