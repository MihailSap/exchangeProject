package ru.urfu.exchangeProject.dto.chat;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.time.Instant;

public record MessageShortResponse(
        String text,
        @JsonProperty("created_at")
        Instant createdAt,
        @JsonProperty("has_photos") boolean hasPhotos
) {
}
