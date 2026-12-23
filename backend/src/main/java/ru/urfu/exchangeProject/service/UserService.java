package ru.urfu.exchangeProject.service;

import org.springframework.data.domain.Page;
import ru.urfu.exchangeProject.dto.auth.RegisterRequest;
import ru.urfu.exchangeProject.dto.user.UserUpdateRequest;
import ru.urfu.exchangeProject.exception.customEx.UserNotFoundException;
import ru.urfu.exchangeProject.model.user.User;

public interface UserService {

    User create(RegisterRequest registerRequest);

    User save(User user);

    String setPasswordResetToken(User user);

    User getById(long id) throws UserNotFoundException;

    User freezeUser(User user, String frozenReason, Long moderatorId);

    User unfreezeUser(User user);

    User getByEmail(String email) throws UserNotFoundException;

    User getByPasswordResetToken(String token);

    User update(UserUpdateRequest userUpdateRequest, User user);

    User deleteAvatar(User user);

    void updatePassword(User user, String newPassword);

    void setNullPasswordResetToken(User user);

    void delete(User user);

    boolean isExistsByEmail(String email);

    User getByEmailConfirmationToken(String token);

    Page<User> searchUsers(String status, String q, int page, int perPage);
}
