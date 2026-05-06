from django.urls import path

from .views import (
    AccountLinkCompleteView,
    ChangePasswordView,
    DeleteAccountView,
    LoginView,
    LogoutView,
    MeView,
    OAuthExchangeView,
    OAuthLinkInitiateView,
    PreferencesView,
    ProfileView,
    RegisterView,
    ResetConsumeView,
    ResetRequestView,
    ResetValidateView,
    SocialLoginView,
)

urlpatterns = [
    path("auth/register", RegisterView.as_view()),
    path("auth/login", LoginView.as_view()),
    path("auth/link/initiate", OAuthLinkInitiateView.as_view()),
    path("auth/link/complete", AccountLinkCompleteView.as_view()),
    path("auth/oauth/exchange", OAuthExchangeView.as_view()),
    path("auth/social-login", SocialLoginView.as_view()),
    path("auth/me", MeView.as_view()),
    path("auth/logout", LogoutView.as_view()),
    path("auth/password/reset-request", ResetRequestView.as_view()),
    path("auth/password/reset-validate", ResetValidateView.as_view()),
    path("auth/password/reset-consume", ResetConsumeView.as_view()),
    path("account/profile", ProfileView.as_view()),
    path("account/password/change", ChangePasswordView.as_view()),
    path("account/preferences", PreferencesView.as_view()),
    path("account", DeleteAccountView.as_view()),
]

