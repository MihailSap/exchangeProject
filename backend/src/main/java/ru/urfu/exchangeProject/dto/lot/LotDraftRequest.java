package ru.urfu.exchangeProject.dto.lot;

import jakarta.validation.constraints.Size;
import org.springframework.web.multipart.MultipartFile;
import ru.urfu.exchangeProject.dto.lot.want.WantCreateRequest;
import ru.urfu.exchangeProject.model.lot.DeliveryMethod;
import ru.urfu.exchangeProject.model.lot.LotType;
import ru.urfu.exchangeProject.validation.Region;
import java.math.BigDecimal;
import java.util.List;

public record LotDraftRequest(@Size(max = 120) String title, @Size(max = 1000) String description,
        Long categoryId, @Region String region, LotType type, DeliveryMethod deliveryMethod, BigDecimal estimatedCost,
        Long revision, String draftKey, List<Long> photoIds, List<Long> photoOrder, List<MultipartFile> photos, List<WantCreateRequest> wants) {
}
