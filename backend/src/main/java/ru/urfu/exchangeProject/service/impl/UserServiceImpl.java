package ru.urfu.exchangeProject.service.impl;

import java.security.SecureRandom;
import java.util.*;
import java.time.LocalDateTime;

import jakarta.validation.ValidationException;
import jakarta.persistence.EntityManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import ru.urfu.exchangeProject.dto.auth.RegisterRequest;
import ru.urfu.exchangeProject.dto.user.UserUpdateRequest;
import ru.urfu.exchangeProject.exception.customEx.UserNotFoundException;
import ru.urfu.exchangeProject.exception.customEx.news.*;
import ru.urfu.exchangeProject.model.notification.NotificationPriority;
import ru.urfu.exchangeProject.model.notification.NotificationType;
import ru.urfu.exchangeProject.model.user.Role;
import ru.urfu.exchangeProject.model.user.User;
import ru.urfu.exchangeProject.model.user.UserStatus;
import ru.urfu.exchangeProject.repository.UserRepository;
import ru.urfu.exchangeProject.service.FileService;
import ru.urfu.exchangeProject.service.NotificationService;
import ru.urfu.exchangeProject.service.OfferService;
import ru.urfu.exchangeProject.service.UserService;

import java.time.Instant;
import jakarta.persistence.criteria.Predicate;
import ru.urfu.exchangeProject.utils.StringUtils;

@Service
public class UserServiceImpl implements UserService {

    private final FileService fileService;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final OfferService offerService;
    private final NotificationService notificationService;
    private final EntityManager entityManager;

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final int TOKEN_BYTES = 32;

    //FIXME: Задавать через переменную
    private static final long TOKEN_EXPIRATION_HOURS = 1;
    private static final int MAX_NAME_LENGTH = 80;

    @Autowired
    public UserServiceImpl(
            FileService fileService,
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            OfferService offerService,
            NotificationService notificationService,
            EntityManager entityManager
    ) {
        this.fileService = fileService;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.offerService = offerService;
        this.notificationService = notificationService;
        this.entityManager = entityManager;
    }

    public User getByEmailConfirmationToken(String token) {
        return userRepository.findByEmailConfirmationToken(token)
                .orElseThrow(EmailConfirmationTokenInvalidException::new);
    }

    @Override
    public User getByEmail(String email) throws UserNotFoundException {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new UserNotFoundException("Ошибка поиска пользователя"));
    }

    @Override
    public User getById(long id) throws UserNotFoundException {
        return userRepository.findById(id)
                .orElseThrow(() -> new UserNotFoundException("Ошибка поиска пользователя"));
    }

    @Transactional
    @Override
    public User freezeUser(User user, String frozenReason, Long moderatorId) {
        user = userRepository.findForUpdate(user.getId()).orElseThrow(() -> new ru.urfu.exchangeProject.exception.customEx.NotFoundException(ru.urfu.exchangeProject.dto.exceptions.ErrorCode.NOT_FOUND_EXCEPTION));
        entityManager.refresh(user);
        if (user.getRole() == Role.ADMIN || frozenReason == null || frozenReason.trim().length() < 3
                || frozenReason.trim().length() > 500) {
            throw new BadRequestException();
        }
        if (user.getStatus() == UserStatus.FROZEN) {
            throw new UserConflictException();
        }
        frozenReason = frozenReason.trim();
        user.setStatus(UserStatus.FROZEN);
        user.setFrozenAt(Instant.now());
        user.setFrozenById(moderatorId);
        user.setFrozenReason(frozenReason);

        User frozenUser = userRepository.save(user);

        offerService.rejectPendingOffersForUser(frozenUser);
        notificationService.create(
                frozenUser, NotificationType.ACCOUNT_FREEZE, NotificationPriority.CRITICAL, "Ваш аккаунт заморожен",
                "Ваш аккаунт заморожен. Причина: " + frozenReason + ".", null);

        return frozenUser;
    }

    @Transactional
    @Override
    public User unfreezeUser(User user) {
        user = userRepository.findForUpdate(user.getId()).orElseThrow(() -> new ru.urfu.exchangeProject.exception.customEx.NotFoundException(ru.urfu.exchangeProject.dto.exceptions.ErrorCode.NOT_FOUND_EXCEPTION));
        entityManager.refresh(user);
        if (user.getStatus() != UserStatus.FROZEN) {
            throw new UserConflictException();
        }
        user.setStatus(UserStatus.ACTIVE);
        user.setFrozenAt(null);
        user.setFrozenById(null);
        user.setFrozenReason(null);
        notificationService.create(
                user, NotificationType.ACCOUNT_UNFREEZE, NotificationPriority.IMPORTANT, "Ваш аккаунт был разморожен.",
                "Ваш аккаунт был разморожен. Все функции сайта снова доступны Вам", null);
        return userRepository.save(user);
    }

    @Transactional
    @Override
    public User create(RegisterRequest registerRequest) {
        User user = new User();
        user.setEmail(registerRequest.email());
        String normalizedName = StringUtils.normalizeString(registerRequest.name());
        if (normalizedName == null || normalizedName.isBlank()
                || normalizedName.length() > MAX_NAME_LENGTH) {
            throw new BadRequestException();
        }
        user.setName(normalizedName);
        user.setPassword(passwordEncoder.encode(registerRequest.password()));
        user.setEmailConfirmed(false);
        user.setRole(Role.USER);
        user.setStatus(UserStatus.ACTIVE);
        user.setCreatedAt(Instant.now());
        user.setUpdatedAt(Instant.now());

        return userRepository.save(user);
    }

    @Transactional
    @Override
    public User update(UserUpdateRequest userUpdateRequest, User user) {
        String newName = userUpdateRequest.name();
        if (newName != null) {
            String normalizedName = StringUtils.normalizeString(newName);
            if (normalizedName == null || normalizedName.isBlank()
                    || normalizedName.length() > MAX_NAME_LENGTH) {
                throw new BadRequestException();
            }
            user.setName(normalizedName);
        }

        String contacts = userUpdateRequest.contacts();
        if(contacts != null){
            user.setContacts(contacts.trim());
        }

        String region = userUpdateRequest.region();
        if(region != null && !region.isBlank()){
            user.setRegion(region);
        }

        MultipartFile avatar = userUpdateRequest.avatar();
        if(avatar != null && avatar.getName() != null && !avatar.getName().isBlank()){
            String oldAvatarUrl = user.getAvatarUrl();
            String newAvatarUrl = fileService.save(avatar);
            user.setAvatarUrl(newAvatarUrl);
            fileService.delete(oldAvatarUrl);
        }

        user.setUpdatedAt(Instant.now());
        return userRepository.save(user);
    }

    @Transactional
    @Override
    public User deleteAvatar(User user) {
        String avatarUrl = user.getAvatarUrl();
        user.setAvatarUrl(null);
        fileService.delete(avatarUrl);
        return userRepository.save(user);
    }

    @Transactional
    @Override
    public void delete(User user) {
        userRepository.delete(user);
    }

    @Transactional
    @Override
    public User save(User user){
        return userRepository.save(user);
    }

    @Transactional(readOnly = true)
    @Override
    public boolean isExistsByEmail(String email) {
        return userRepository.existsByEmail(email);
    }

    @Transactional
    @Override
    public void updatePassword(User user, String newPassword) {
        String newEncodedPassword = passwordEncoder.encode(newPassword);
        user.setPassword(newEncodedPassword);
        userRepository.save(user);
    }

    @Transactional(readOnly = true)
    private boolean isExistsByName(String name) {
        return userRepository.existsByName(name);
    }

    @Transactional
    @Override
    public String setPasswordResetToken(User user) {
        byte[] randomBytes = new byte[TOKEN_BYTES];
        SECURE_RANDOM.nextBytes(randomBytes);

        String token = Base64.getUrlEncoder()
                .withoutPadding()
                .encodeToString(randomBytes);

        user.setPasswordResetToken(token);
        user.setPasswordResetTokenExpiresAt(
                LocalDateTime.now().plusHours(TOKEN_EXPIRATION_HOURS)
        );

        userRepository.save(user);
        return token;
    }

    @Transactional(readOnly = true)
    @Override
    public User getByPasswordResetToken(String token) {
        User user = userRepository.findByPasswordResetToken(token)
                .orElseThrow(TokenInvalidException::new);
        if (user.getPasswordResetTokenExpiresAt() == null
                || user.getPasswordResetTokenExpiresAt().isBefore(LocalDateTime.now())) {
            throw new TokenExpiredException();
        }
        return user;
    }

    @Transactional
    @Override
    public void setNullPasswordResetToken(User user){
        user.setPasswordResetToken(null);
        user.setPasswordResetTokenExpiresAt(null);
        userRepository.save(user);
    }

    @Transactional(readOnly = true)
    @Override
    public Page<User> searchUsers(
            String status,
            String q,
            int page,
            int perPage
    ) {
        List<UserStatus> statuses = parseStatuses(status);

        q = q != null ? q.trim() : "";

        if (q.length() > 200) {
            throw new BadRequestException();
        }

        String searchQuery;
        String normalizedQuery = StringUtils.normalizeSearchString(q);
        if(normalizedQuery == null){
            searchQuery = "";
        } else {
            searchQuery = normalizedQuery;
        }

        if (searchQuery.length() > 200) {
            throw new BadRequestException();
        }

        Specification<User> specification = (root, query, criteriaBuilder) -> {
            List<Predicate> predicates = new ArrayList<>();

            if (!statuses.isEmpty()) {
                predicates.add(root.get("status").in(statuses));
            }

            if (!searchQuery.isBlank()) {
                String pattern = "%" + searchQuery + "%";
                Predicate namePredicate = criteriaBuilder.like(
                        criteriaBuilder.lower(root.get("name")),
                        pattern
                );
                Predicate emailPredicate = criteriaBuilder.like(
                        criteriaBuilder.lower(root.get("email")),
                        pattern
                );
                predicates.add(criteriaBuilder.or(namePredicate, emailPredicate));
            }

            return criteriaBuilder.and(predicates.toArray(new Predicate[0]));
        };

        Pageable pageable = PageRequest.of(
                page - 1,
                perPage,
                Sort.by(
                        Sort.Order.desc("createdAt"),
                        Sort.Order.desc("id")
                )
        );

        return userRepository.findAll(specification, pageable);
    }

    private List<UserStatus> parseStatuses(String status) {
        if (status == null || status.isBlank()) {
            return List.of();
        }

        try {
            return Arrays.stream(status.split("\\|"))
                    .map(String::trim)
                    .map(value -> UserStatus.valueOf(value.toUpperCase(Locale.ROOT)))
                    .distinct()
                    .toList();
        } catch (IllegalArgumentException exception) {
            throw new BadRequestException();
        }
    }
}
