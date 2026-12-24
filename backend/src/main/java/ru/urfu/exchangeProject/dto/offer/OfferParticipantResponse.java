package ru.urfu.exchangeProject.dto.offer;

import com.fasterxml.jackson.annotation.JsonProperty;

public record OfferParticipantResponse(Long id, String name, @JsonProperty("avatar_url") String avatarUrl) {
}
