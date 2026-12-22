package ru.urfu.exchangeProject.dto.lot;

import com.fasterxml.jackson.annotation.JsonProperty;
import ru.urfu.exchangeProject.model.lot.LotStatus;

import java.util.List;
import java.util.Map;

public record LotListResponse(
        List<LotResponse> data,
        Meta meta
) {
    public record Meta(
            int page,
            @JsonProperty("per_page")
            int perPage,
            long total,
            @JsonProperty("status_counts")
            Map<LotStatus, Long> statusCounts
    ) {
        public Meta(int page, int perPage, long total) {
            this(page, perPage, total, Map.of());
        }
    }
}