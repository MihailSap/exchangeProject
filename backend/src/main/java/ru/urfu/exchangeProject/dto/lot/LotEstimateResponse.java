package ru.urfu.exchangeProject.dto.lot;

import java.math.BigDecimal;
import java.util.List;

public record LotEstimateResponse(
        BigDecimal recommended,
        BigDecimal minimum,
        BigDecimal maximum,
        int sampleCount,
        int internalSampleCount,
        int externalSampleCount,
        Source source,
        AiStatus aiStatus,
        SearchStatus searchStatus,
        String product,
        List<String> characteristics,
        String condition,
        String explanation,
        List<ExternalSource> externalSources
) {
    public enum Source { SITE, HYBRID, WEB, INSUFFICIENT }
    public enum AiStatus { USED, UNCONFIGURED, UNAVAILABLE, NOT_REQUESTED }
    public enum SearchStatus { NOT_REQUIRED, USED, NO_VERIFIED_RESULTS, UNAVAILABLE, NOT_ATTEMPTED }

    public record ExternalSource(String title, String url, BigDecimal price) {}
}
