package ru.urfu.exchangeProject.utils;

import ru.urfu.exchangeProject.exception.customEx.news.AccountFrozenException;
import ru.urfu.exchangeProject.exception.customEx.news.EmailNotConfirmedException;
import ru.urfu.exchangeProject.model.user.User;
import ru.urfu.exchangeProject.model.user.UserStatus;

public final class UserValidationUtils {

    public static void validateUserStatus(User user){
        if(user.getStatus() == UserStatus.FROZEN){
            throw new AccountFrozenException(user.getFrozenReason());
        }
    }

    public static void validateEmailConfirmed(User user){
        if(!user.isEmailConfirmed()){
            throw new EmailNotConfirmedException();
        }
    }
}
