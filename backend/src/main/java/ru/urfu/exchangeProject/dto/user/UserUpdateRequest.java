package ru.urfu.exchangeProject.dto.user;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.web.multipart.MultipartFile;
import ru.urfu.exchangeProject.validation.Region;

public record UserUpdateRequest(
        String name,
        @Size(max = 500)
        String contacts,
        @Region
        String region,
        MultipartFile avatar
) {
}
