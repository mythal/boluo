use std::net::IpAddr;
use std::sync::LazyLock;

use super::api::{
    Login, LoginReturn, Register, ResetPassword, ResetPasswordConfirm, ResetPasswordTokenCheck,
};
use super::models::User;
use crate::channels::Channel;
use crate::error::{AppError, Find, ValidationFailed};
use crate::interface::{self, response};
use crate::interface::{missing, ok_response, parse_body, parse_query};
use crate::mail;
use crate::media::{check_upload_rate_limit, upload, upload_params};
use crate::rate_limit;
use crate::session::{
    add_session_cookie, add_settings_cookie, remove_session_cookie, revoke_session,
};
use crate::spaces::Space;
use crate::users::api::{
    CheckEmailExists, CheckUsernameExists, EditUser, EmailVerificationStatus, GetMe, QueryUser,
    ResendEmailVerificationResult,
};
use crate::users::models::UserExt;
use crate::utils::id;
use governor::{DefaultDirectRateLimiter, DefaultKeyedRateLimiter, RateLimiter};
use hyper::body::{Body, Incoming};
use hyper::{Method, Request};
use uuid::Uuid;

static LOGIN_LIMITER: LazyLock<DefaultKeyedRateLimiter<String>> =
    LazyLock::new(|| RateLimiter::keyed(rate_limit::per_minute(rate_limit::LOGIN_PER_MINUTE)));
static LOGIN_IP_LIMITER: LazyLock<DefaultKeyedRateLimiter<IpAddr>> =
    LazyLock::new(|| RateLimiter::keyed(rate_limit::per_minute(rate_limit::LOGIN_IP_PER_MINUTE)));
static LOGIN_IPV6_PREFIX_LIMITER: LazyLock<DefaultKeyedRateLimiter<rate_limit::Ipv6Prefix64>> =
    LazyLock::new(|| RateLimiter::keyed(rate_limit::per_minute(rate_limit::LOGIN_IP_PER_MINUTE)));
static MAIL_GLOBAL_LIMITER: LazyLock<DefaultDirectRateLimiter> = LazyLock::new(|| {
    RateLimiter::direct(rate_limit::per_minute(rate_limit::MAIL_GLOBAL_PER_MINUTE))
});
static REGISTER_EMAIL_LIMITER: LazyLock<DefaultKeyedRateLimiter<String>> =
    LazyLock::new(|| RateLimiter::keyed(rate_limit::per_hour(rate_limit::REGISTER_EMAIL_PER_HOUR)));
static RESET_PASSWORD_EMAIL_LIMITER: LazyLock<DefaultKeyedRateLimiter<String>> =
    LazyLock::new(|| {
        RateLimiter::keyed(rate_limit::per_hour(
            rate_limit::RESET_PASSWORD_EMAIL_PER_HOUR,
        ))
    });
static RESET_PASSWORD_IP_LIMITER: LazyLock<DefaultKeyedRateLimiter<IpAddr>> = LazyLock::new(|| {
    RateLimiter::keyed(rate_limit::per_hour(rate_limit::RESET_PASSWORD_IP_PER_HOUR))
});
static RESET_PASSWORD_IPV6_PREFIX_LIMITER: LazyLock<
    DefaultKeyedRateLimiter<rate_limit::Ipv6Prefix64>,
> = LazyLock::new(|| {
    RateLimiter::keyed(rate_limit::per_hour(rate_limit::RESET_PASSWORD_IP_PER_HOUR))
});
static RESEND_EMAIL_VERIFICATION_USER_LIMITER: LazyLock<DefaultKeyedRateLimiter<Uuid>> =
    LazyLock::new(|| {
        RateLimiter::keyed(rate_limit::per_hour(
            rate_limit::RESEND_EMAIL_VERIFICATION_USER_PER_HOUR,
        ))
    });
static EMAIL_CHANGE_EMAIL_LIMITER: LazyLock<DefaultKeyedRateLimiter<String>> =
    LazyLock::new(|| {
        RateLimiter::keyed(rate_limit::per_hour(
            rate_limit::EMAIL_CHANGE_EMAIL_PER_HOUR,
        ))
    });

pub fn start_rate_limiter_cleanup() {
    rate_limit::start_cleanup_task(
        || {
            LOGIN_LIMITER.retain_recent();
            LOGIN_IP_LIMITER.retain_recent();
            LOGIN_IPV6_PREFIX_LIMITER.retain_recent();
            REGISTER_EMAIL_LIMITER.retain_recent();
            RESET_PASSWORD_EMAIL_LIMITER.retain_recent();
            RESET_PASSWORD_IP_LIMITER.retain_recent();
            RESET_PASSWORD_IPV6_PREFIX_LIMITER.retain_recent();
            RESEND_EMAIL_VERIFICATION_USER_LIMITER.retain_recent();
            EMAIL_CHANGE_EMAIL_LIMITER.retain_recent();
        },
        || {
            LOGIN_LIMITER.shrink_to_fit();
            LOGIN_IP_LIMITER.shrink_to_fit();
            LOGIN_IPV6_PREFIX_LIMITER.shrink_to_fit();
            REGISTER_EMAIL_LIMITER.shrink_to_fit();
            RESET_PASSWORD_EMAIL_LIMITER.shrink_to_fit();
            RESET_PASSWORD_IP_LIMITER.shrink_to_fit();
            RESET_PASSWORD_IPV6_PREFIX_LIMITER.shrink_to_fit();
            RESEND_EMAIL_VERIFICATION_USER_LIMITER.shrink_to_fit();
            EMAIL_CHANGE_EMAIL_LIMITER.shrink_to_fit();
        },
    );
}

async fn register(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<User, AppError> {
    let Register {
        email,
        username,
        nickname,
        password,
    }: Register = interface::parse_body(req).await?;

    let normalized_email = email.trim().to_ascii_lowercase();
    crate::validators::EMAIL.run(&normalized_email)?;
    REGISTER_EMAIL_LIMITER
        .check_key(&normalized_email)
        .map_err(|_| AppError::LimitExceeded("This email is requested too many times."))?;

    let user = User::register(&ctx.db, &normalized_email, &username, &nickname, &password).await?;
    metrics::gauge!("boluo_server_users_current").increment(1.0);

    // Send email verification
    send_email_verification(ctx, &user.email, &user.id, None).await?;

    tracing::info!(
        event = "user.registration.completed",
        id = %user.id,
        "A new user was registered and verification email sent"
    );
    Ok(user)
}

pub async fn query_user(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<Option<User>, AppError> {
    use crate::session::authenticate;

    let QueryUser { id } = parse_query(req.uri())?;

    let id = if let Some(id) = id {
        id
    } else {
        match authenticate(ctx, &req).await {
            Ok(session) => session.user_id,
            Err(AppError::Unauthenticated(_)) => return Ok(None),
            Err(e) => return Err(e),
        }
    };

    User::get_by_id_with_cache(&ctx.db, &id)
        .await
        .or_not_found()
        .map(Some)
}

pub async fn query_self(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<Option<User>, AppError> {
    use crate::session::authenticate;

    let session = authenticate(ctx, &req).await;
    match session {
        Ok(session) => Ok(Some(
            User::get_by_id_with_cache(&ctx.db, &session.user_id)
                .await
                .or_not_found()?,
        )),
        Err(AppError::Unauthenticated(_)) => Ok(None),
        Err(e) => Err(e),
    }
}

pub async fn query_settings(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<serde_json::Value, AppError> {
    use crate::session::authenticate;
    let Ok(session) = authenticate(ctx, &req).await else {
        return Ok(serde_json::json!({}));
    };

    let user_ext = UserExt::get_with_cache(&ctx.db, session.user_id).await;
    Ok(user_ext
        .map(|ext| ext.settings)
        .unwrap_or(serde_json::json!({})))
}

pub async fn login<B: Body>(
    ctx: &crate::context::AppContext,
    req: Request<B>,
) -> Result<interface::Response, AppError> {
    use crate::session;

    let origin = req
        .headers()
        .get(hyper::header::ORIGIN)
        .and_then(|x| x.to_str().ok())
        .map(|s| s.to_string());
    let client_ip = crate::client_ip::ClientIp::require(&req)?;
    let form: Login = interface::parse_body(req).await?;

    // Limit both the resolved client address and normalized username so rotating
    // either one alone cannot bypass login throttling.
    let username = if form.username.contains('@') {
        form.username.trim().to_lowercase()
    } else {
        form.username.trim().to_string()
    };
    if let Some(prefix) = rate_limit::Ipv6Prefix64::from_ip(client_ip) {
        LOGIN_IPV6_PREFIX_LIMITER.check_key(&prefix).map_err(|_| {
            tracing::warn!(
                event = "authentication.login_rate_limited",
                limit = "client_ipv6_prefix",
                client_ip = %client_ip,
                client_ipv6_prefix = %prefix,
                "Login rate limit exceeded for client IPv6 prefix"
            );
            AppError::LimitExceeded("Too many login attempts, please try again later.")
        })?;
    }
    LOGIN_IP_LIMITER.check_key(&client_ip).map_err(|_| {
        tracing::warn!(
            event = "authentication.login_rate_limited",
            limit = "client_ip",
            client_ip = %client_ip,
            "Login rate limit exceeded for client address"
        );
        AppError::LimitExceeded("Too many login attempts, please try again later.")
    })?;
    LOGIN_LIMITER.check_key(&username).map_err(|_| {
        tracing::warn!(
            event = "authentication.login_rate_limited",
            limit = "username",
            "Login rate limit exceeded for username"
        );
        AppError::LimitExceeded("Too many login attempts, please try again later.")
    })?;
    let mut conn = ctx.db.acquire().await?;
    let login_failed_counter = metrics::counter!("boluo_server_users_login_failed_total");
    let user = User::login(&mut *conn, &username, &form.password)
        .await
        .inspect_err(|err| {
            tracing::warn!(
                event = "authentication.login_failed",
                error = %err,
                "Failed to login, password may be incorrect"
            );
            login_failed_counter.increment(1);
        })
        .inspect(|user| {
            if let Some(user) = user {
                tracing::info!(
                    event = "authentication.login_succeeded",
                    id = %user.id,
                    "A user logged in"
                );
            } else {
                login_failed_counter.increment(1);
                tracing::warn!(
                    event = "authentication.login_failed",
                    "Failed to login, username may be incorrect"
                );
            }
        })
        .or_no_permission()?;
    let user_id = user.id;
    drop(conn);
    let session = session::start(&ctx.db, user_id).await?;
    let token: String = session::token(ctx.signer(), &session.id);
    let token = if form.with_token { Some(token) } else { None };
    let my_spaces = Space::get_by_user_with_cache(&ctx.db, user_id).await?;
    let mut conn = ctx.db.acquire().await?;
    let my_channels = Channel::get_by_user(&mut conn, user_id).await?;
    drop(conn);
    let user_ext = UserExt::get_with_cache(&ctx.db, user_id).await;
    let settings = user_ext
        .map(|ext| ext.settings)
        .unwrap_or(serde_json::json!({}));
    let me = GetMe {
        user,
        settings: settings.clone(),
        my_spaces,
        my_channels,
    };
    let mut response = ok_response(LoginReturn { me, token });
    let headers = response.headers_mut();
    add_settings_cookie(origin.as_deref(), &settings, headers);
    if !form.with_token {
        add_session_cookie(
            ctx.signer(),
            origin.as_deref(),
            &session.id,
            ctx.insecure_cookies(),
            headers,
        );
    }
    Ok(response)
}

pub async fn logout(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<interface::Response, AppError> {
    use crate::session::authenticate;

    if let Ok(session) = authenticate(ctx, &req).await {
        revoke_session(&ctx.db, ctx.redis.as_ref(), session.id).await?;
    }
    let mut response = ok_response(true);
    remove_session_cookie(response.headers_mut());
    Ok(response)
}

pub async fn edit(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<User, AppError> {
    use crate::csrf::authenticate;
    let session = authenticate(ctx, &req).await?;
    let EditUser {
        nickname,
        bio,
        avatar,
        default_color,
    }: EditUser = parse_body(req).await?;
    User::edit(
        &ctx.db,
        &session.user_id,
        nickname,
        bio,
        avatar,
        default_color,
    )
    .await
    .map_err(Into::into)
}

/// Avatar types; WebP comes from client-side compression before upload.
pub fn is_image(mime: &Option<String>) -> bool {
    matches!(
        mime.as_deref(),
        Some("image/png" | "image/gif" | "image/jpeg" | "image/webp")
    )
}

pub async fn update_settings(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<serde_json::Value, AppError> {
    use crate::csrf::authenticate;
    let session = authenticate(ctx, &req).await?;
    let settings: serde_json::Value = parse_body(req).await?;
    let user_ext = UserExt::update_settings(&ctx.db, session.user_id, settings).await?;
    Ok(user_ext.settings)
}

pub async fn partial_update_settings(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<serde_json::Value, AppError> {
    use crate::csrf::authenticate;
    let session = authenticate(ctx, &req).await?;
    let settings: serde_json::Value = parse_body(req).await?;
    let user_ext = UserExt::partial_update_settings(&ctx.db, session.user_id, settings).await?;
    Ok(user_ext.settings)
}

pub async fn edit_avatar(
    ctx: &crate::context::AppContext,
    req: Request<Incoming>,
) -> Result<User, AppError> {
    use crate::csrf::authenticate;
    let session = authenticate(ctx, &req).await?;
    check_upload_rate_limit(&session.user_id)?;
    let params = upload_params(req.uri())?;
    if !is_image(&params.mime_type) {
        return Err(ValidationFailed("Incorrect File Format").into());
    }
    let media_id = id();
    let media = upload(ctx.storage(), req, media_id, params, 1024 * 1024).await?;
    let mut conn = ctx.db.acquire().await?;
    let media = media.create(&mut *conn, session.user_id, "avatar").await?;
    User::edit(
        &mut *conn,
        &session.user_id,
        None,
        None,
        Some(media.id),
        None,
    )
    .await
    .map_err(Into::into)
}

pub async fn remove_avatar(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<User, AppError> {
    use crate::csrf::authenticate;
    let session = authenticate(ctx, &req).await?;

    User::remove_avatar(&ctx.db, &session.user_id)
        .await
        .map_err(Into::into)
}

pub async fn check_email_exists(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<bool, AppError> {
    let CheckEmailExists { email } = parse_query(req.uri())?;
    let user = User::get_by_email(&ctx.db, &email).await?;
    Ok(user.is_some())
}

pub async fn check_username_exists(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<bool, AppError> {
    let CheckUsernameExists { username } = parse_query(req.uri())?;
    let user = User::get_by_username(&ctx.db, &username).await?;
    Ok(user.is_some())
}

pub fn token_key(token: &str) -> Vec<u8> {
    let mut key = b"reset_password:".to_vec();
    key.extend_from_slice(token.as_bytes());
    key
}

async fn send_limited_mail(
    ctx: &crate::context::AppContext,
    to: &str,
    subject: &str,
    html: &str,
) -> Result<(), AppError> {
    MAIL_GLOBAL_LIMITER
        .check()
        .map_err(|_| AppError::LimitExceeded("Too many emails, please try again later."))?;
    mail::send(&ctx.config.mail, to, subject, html)
        .await
        .map_err(AppError::Unexpected)
}

pub async fn reset_password(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<(), AppError> {
    let client_ip = crate::client_ip::ClientIp::require(&req)?;
    let ResetPassword { email, lang } = parse_body(req).await?;
    let email = email.trim().to_lowercase();
    crate::validators::EMAIL.run(&email)?;

    if let Some(prefix) = rate_limit::Ipv6Prefix64::from_ip(client_ip) {
        RESET_PASSWORD_IPV6_PREFIX_LIMITER
            .check_key(&prefix)
            .map_err(|_| {
                tracing::warn!(
                    event = "authentication.password_reset_rate_limited",
                    limit = "client_ipv6_prefix",
                    client_ip = %client_ip,
                    client_ipv6_prefix = %prefix,
                    "Password reset rate limit exceeded for client IPv6 prefix"
                );
                AppError::LimitExceeded("Too many password reset requests, please try again later.")
            })?;
    }
    RESET_PASSWORD_IP_LIMITER
        .check_key(&client_ip)
        .map_err(|_| {
            tracing::warn!(
                event = "authentication.password_reset_rate_limited",
                limit = "client_ip",
                client_ip = %client_ip,
                "Password reset rate limit exceeded for client address"
            );
            AppError::LimitExceeded("Too many password reset requests, please try again later.")
        })?;
    RESET_PASSWORD_EMAIL_LIMITER
        .check_key(&email)
        .map_err(|_| AppError::LimitExceeded("This email is requested too many times."))?;

    let user = {
        let mut conn = ctx.db.acquire().await?;
        User::get_by_email(&mut *conn, &email).await?
    };
    let Some(user) = user else {
        // Do not reveal whether an account exists for the supplied email address.
        return Ok(());
    };

    let token = {
        let mut conn = ctx.db.acquire().await?;
        User::generate_reset_token(&mut *conn, user.id)
            .await?
            .to_string()
    };

    let site_url = ctx.get_site_url()?;

    let lang = lang.as_deref().unwrap_or("en");
    match lang {
        "zh" | "zh-CN" | "zh_CN" => {
            send_limited_mail(
                ctx,
                &email,
                include_str!("../../text/reset-password/title.zh-CN.txt").trim(),
                &format!(
                    include_str!("../../text/reset-password/content.zh-CN.html"),
                    site_url, token
                ),
            )
            .await
        }
        "zh-TW" | "zh_TW" => {
            send_limited_mail(
                ctx,
                &email,
                include_str!("../../text/reset-password/title.zh-TW.txt").trim(),
                &format!(
                    include_str!("../../text/reset-password/content.zh-TW.html"),
                    site_url, token
                ),
            )
            .await
        }
        "ja" => {
            send_limited_mail(
                ctx,
                &email,
                include_str!("../../text/reset-password/title.ja.txt").trim(),
                &format!(
                    include_str!("../../text/reset-password/content.ja.html"),
                    site_url, token
                ),
            )
            .await
        }
        _ => {
            send_limited_mail(
                ctx,
                &email,
                include_str!("../../text/reset-password/title.en.txt").trim(),
                &format!(
                    include_str!("../../text/reset-password/content.en.html"),
                    site_url, token
                ),
            )
            .await
        }
    }?;
    Ok(())
}

pub async fn reset_password_token_check(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<bool, AppError> {
    let ResetPasswordTokenCheck { token } = parse_query(req.uri())?;
    let mut conn = ctx.db.acquire().await?;
    let token = token
        .parse::<Uuid>()
        .map_err(|_| AppError::BadRequest("Invalid token".to_string()))?;
    match User::get_by_reset_token(&mut *conn, token).await {
        Ok(_) => Ok(true),
        Err(sqlx::Error::RowNotFound) => Ok(false),
        Err(error) => Err(error.into()),
    }
}

pub async fn reset_password_confirm(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<(), AppError> {
    let ResetPasswordConfirm { token, password } = parse_body(req).await?;
    let token = token
        .parse::<Uuid>()
        .map_err(|_| AppError::BadRequest("Invalid token".to_string()))?;
    User::reset_password(&ctx.db, ctx.redis.as_ref(), token, &password).await?;
    Ok(())
}

async fn send_email_verification(
    ctx: &crate::context::AppContext,
    email: &str,
    user_id: &Uuid,
    lang: Option<&str>,
) -> Result<(), AppError> {
    let token = User::generate_email_verification_token(ctx.signer(), user_id);
    let lang = lang.unwrap_or("en");

    let site_url = ctx.get_site_url()?;

    match lang {
        "zh" | "zh-CN" | "zh_CN" => {
            send_limited_mail(
                ctx,
                email,
                include_str!("../../text/email-verification/title.zh-CN.txt").trim(),
                &format!(
                    include_str!("../../text/email-verification/content.zh-CN.html"),
                    site_url, token
                ),
            )
            .await
        }
        "zh-TW" | "zh_TW" => {
            send_limited_mail(
                ctx,
                email,
                include_str!("../../text/email-verification/title.zh-TW.txt").trim(),
                &format!(
                    include_str!("../../text/email-verification/content.zh-TW.html"),
                    site_url, token
                ),
            )
            .await
        }
        "ja" => {
            send_limited_mail(
                ctx,
                email,
                include_str!("../../text/email-verification/title.ja.txt").trim(),
                &format!(
                    include_str!("../../text/email-verification/content.ja.html"),
                    site_url, token
                ),
            )
            .await
        }
        _ => {
            send_limited_mail(
                ctx,
                email,
                include_str!("../../text/email-verification/title.en.txt").trim(),
                &format!(
                    include_str!("../../text/email-verification/content.en.html"),
                    site_url, token
                ),
            )
            .await
        }
    }?;
    Ok(())
}

pub async fn verify_email(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<bool, AppError> {
    use crate::users::api::VerifyEmail;
    let VerifyEmail { token } = parse_query(req.uri())?;

    let user_id = User::verify_email_verification_token(ctx.signer(), &token)
        .map_err(|e| AppError::BadRequest(format!("Invalid verification token: {}", e)))?;

    User::verify_email(&ctx.db, ctx.redis.as_ref(), &user_id).await?;

    tracing::info!(
        user_id = %user_id,
        "User email verified successfully"
    );

    Ok(true)
}

pub async fn resend_email_verification(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<ResendEmailVerificationResult, AppError> {
    use crate::session::authenticate;
    use crate::users::api::ResendEmailVerification;

    let session = authenticate(ctx, &req).await?;
    let ResendEmailVerification { lang } = parse_body(req).await?;

    let user = User::get_by_id_with_cache(&ctx.db, &session.user_id)
        .await
        .or_not_found()?;

    // Check if email is already verified
    let is_verified = UserExt::is_email_verified(&ctx.db, session.user_id).await?;
    if is_verified {
        return Ok(ResendEmailVerificationResult::AlreadyVerified);
    }

    RESEND_EMAIL_VERIFICATION_USER_LIMITER
        .check_key(&session.user_id)
        .map_err(|_| AppError::LimitExceeded("This email is requested too many times."))?;

    tracing::debug!(
        event = "user.email_verification.resending",
        user_id = %user.id,
        "Resending email verification"
    );
    send_email_verification(ctx, &user.email, &user.id, lang.as_deref()).await?;

    tracing::info!(
        event = "user.email_verification.resent",
        user_id = %user.id,
        "Resent email verification"
    );

    Ok(ResendEmailVerificationResult::Sent)
}

pub async fn check_email_verification_status(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<EmailVerificationStatus, AppError> {
    use crate::session::authenticate;

    let session = authenticate(ctx, &req).await?;
    let is_verified = UserExt::is_email_verified(&ctx.db, session.user_id).await?;

    Ok(EmailVerificationStatus { is_verified })
}

async fn send_email_change_verification(
    ctx: &crate::context::AppContext,
    new_email: &str,
    user_id: &Uuid,
    lang: Option<&str>,
) -> Result<(), AppError> {
    let token = User::generate_email_change_token(ctx.signer(), user_id, new_email);
    let lang = lang.unwrap_or("en");

    let site_url = ctx.get_site_url()?;

    match lang {
        "zh" | "zh-CN" | "zh_CN" => {
            send_limited_mail(
                ctx,
                new_email,
                include_str!("../../text/email-change/title.zh-CN.txt").trim(),
                &format!(
                    include_str!("../../text/email-change/content.zh-CN.html"),
                    site_url, token
                ),
            )
            .await
        }
        "zh-TW" | "zh_TW" => {
            send_limited_mail(
                ctx,
                new_email,
                include_str!("../../text/email-change/title.zh-TW.txt").trim(),
                &format!(
                    include_str!("../../text/email-change/content.zh-TW.html"),
                    site_url, token
                ),
            )
            .await
        }
        "ja" => {
            send_limited_mail(
                ctx,
                new_email,
                include_str!("../../text/email-change/title.ja.txt").trim(),
                &format!(
                    include_str!("../../text/email-change/content.ja.html"),
                    site_url, token
                ),
            )
            .await
        }
        _ => {
            send_limited_mail(
                ctx,
                new_email,
                include_str!("../../text/email-change/title.en.txt").trim(),
                &format!(
                    include_str!("../../text/email-change/content.en.html"),
                    site_url, token
                ),
            )
            .await
        }
    }?;
    Ok(())
}

pub async fn request_email_change(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<(), AppError> {
    use crate::session::authenticate;
    use crate::users::api::RequestEmailChange;

    let session = authenticate(ctx, &req).await?;
    let RequestEmailChange { new_email, lang } = parse_body(req).await?;

    let new_email = new_email.trim().to_lowercase();
    crate::validators::EMAIL.run(&new_email)?;

    let current_user = User::get_by_id_with_cache(&ctx.db, &session.user_id)
        .await
        .or_not_found()?;

    if current_user.email == new_email {
        return Err(AppError::BadRequest(
            "New email is the same as current email".to_string(),
        ));
    }

    if User::get_by_email(&ctx.db, &new_email).await?.is_some() {
        return Err(AppError::Conflict(
            "Email address is already in use".to_string(),
        ));
    }

    EMAIL_CHANGE_EMAIL_LIMITER
        .check_key(&new_email)
        .map_err(|_| AppError::LimitExceeded("This email is requested too many times."))?;

    send_email_change_verification(ctx, &new_email, &session.user_id, lang.as_deref()).await?;

    tracing::info!(
        event = "user.email_change.verification_sent",
        user_id = %session.user_id,
        "Email change verification sent"
    );

    Ok(())
}

pub async fn confirm_email_change(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<User, AppError> {
    use crate::users::api::ConfirmEmailChange;

    let ConfirmEmailChange { token } = parse_body(req).await?;

    let (user_id, new_email) = User::verify_email_change_token(ctx.signer(), &token)
        .map_err(|e| AppError::BadRequest(format!("Invalid email change token: {}", e)))?;

    User::get_by_id_with_cache(&ctx.db, &user_id)
        .await
        .or_not_found()?;
    let updated_user = {
        let mut conn = ctx.db.acquire().await?;
        User::change_email(&mut *conn, &user_id, &new_email).await?
    };

    // Mark the new email as verified since user confirmed the change via email
    User::mark_email_verified(&ctx.db, ctx.redis.as_ref(), &user_id).await?;

    tracing::info!(
        event = "user.email_change.completed",
        user_id = %user_id,
        "User email changed successfully"
    );

    Ok(updated_user)
}

/// https://meta.discourse.org/t/setup-discourseconnect-official-single-sign-on-for-discourse-sso/13045
pub async fn discourse_login(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<interface::Response, AppError> {
    use super::api::{DiscourseConnect, DiscoursePayload, DiscourseResponse};
    use crate::session::authenticate;

    let current_url = req.uri().to_string();
    use base64::{Engine as _, engine::general_purpose::STANDARD as base64_engine};
    use ring::hmac;

    // Parse the SSO request
    let DiscourseConnect { sso, sig } = parse_query(req.uri())?;

    tracing::info!("Starting DiscourseConnect SSO authentication");

    let sso_secret = ctx
        .config
        .discourse_sso_secret
        .as_deref()
        .ok_or(AppError::BadRequest(
            "DISCOURSE_SSO_SECRET not configured".to_string(),
        ))?;

    // Verify the signature
    let key = hmac::Key::new(hmac::HMAC_SHA256, sso_secret.as_bytes());
    let expected_sig = hex::encode(hmac::sign(&key, sso.as_bytes()).as_ref());
    if sig != expected_sig {
        return Err(AppError::BadRequest("Invalid signature".to_string()));
    }

    // Decode the SSO payload
    let payload_bytes = base64_engine
        .decode(&sso)
        .map_err(|_| AppError::BadRequest("Invalid base64 payload".to_string()))?;
    let payload_str = String::from_utf8(payload_bytes)
        .map_err(|_| AppError::BadRequest("Invalid UTF-8 payload".to_string()))?;

    // Parse the payload parameters
    let payload: DiscoursePayload = serde_urlencoded::from_str(&payload_str)
        .map_err(|_| AppError::BadRequest("Invalid payload format".to_string()))?;

    let site_url = ctx.get_site_url()?;

    // Authenticate the user
    let session = match authenticate(ctx, &req).await {
        Ok(session) => session,
        Err(AppError::Unauthenticated(_)) => {
            // User not authenticated, redirect to login with next parameter

            // Encode the current request URL as the next parameter
            use crate::utils::url_percent_encode;
            let encoded_next = url_percent_encode(&current_url);
            let login_url = format!("{site_url}/account/login",);
            let redirect_url = format!("{}?next={}", login_url, encoded_next);

            tracing::info!(
                event = "authentication.discourse.login_required",
                "Redirecting unauthenticated user to login"
            );

            return hyper::Response::builder()
                .status(hyper::StatusCode::FOUND)
                .header(hyper::header::LOCATION, redirect_url)
                .body(interface::ResponseBytes::new())
                .map_err(|e| AppError::Unexpected(e.into()));
        }
        Err(e) => return Err(e),
    };

    // Get user data
    let user = User::get_by_id_with_cache(&ctx.db, &session.user_id)
        .await
        .or_not_found()?;
    let email_verified: bool = UserExt::is_email_verified(&ctx.db, user.id).await?;

    if !email_verified {
        use crate::utils::url_percent_encode;
        let encoded_next = url_percent_encode(&current_url);
        let redirect_url = format!(
            "{site_url}/account/verify-email?source=forum_login&next={}",
            encoded_next
        );

        tracing::info!(
            event = "authentication.discourse.email_verification_required",
            user_id = %user.id,
            "Redirecting unverified user to verify email"
        );

        return hyper::Response::builder()
            .status(hyper::StatusCode::FOUND)
            .header(hyper::header::LOCATION, redirect_url)
            .body(interface::ResponseBytes::new())
            .map_err(|e| AppError::Unexpected(e.into()));
    }

    tracing::info!(
        event = "authentication.discourse.succeeded",
        user_id = %user.id,
        "User authenticated for DiscourseConnect SSO"
    );

    // Build avatar URL if user has avatar
    let avatar_url = user
        .avatar_id
        .map(|avatar_id| format!("{}/{}", ctx.media_public_url(), avatar_id));

    // Create response payload
    let response_data = DiscourseResponse {
        nonce: payload.nonce,
        external_id: user.id.to_string(),
        email: user.email,
        username: user.username,
        name: user.nickname,
        require_activation: false,
        bio: if user.bio.is_empty() {
            None
        } else {
            Some(user.bio)
        },
        avatar_url,
    };

    // Encode the response
    let response_payload = serde_urlencoded::to_string(&response_data)
        .map_err(|_| AppError::BadRequest("Failed to encode response".to_string()))?;
    let response_base64 = base64_engine.encode(&response_payload);

    // Sign the response
    let response_sig = hex::encode(hmac::sign(&key, response_base64.as_bytes()).as_ref());

    // Build the redirect URL
    use percent_encoding::{AsciiSet, CONTROLS, utf8_percent_encode};
    const FRAGMENT: &AsciiSet = &CONTROLS.add(b' ').add(b'"').add(b'<').add(b'>').add(b'`');

    let encoded_sso = utf8_percent_encode(&response_base64, FRAGMENT).to_string();
    let redirect_url = format!(
        "{}?sso={}&sig={}",
        payload.return_sso_url, encoded_sso, response_sig
    );

    tracing::info!(
        event = "authentication.discourse.redirected",
        "Redirecting user back to Discourse"
    );

    // Return redirect response
    hyper::Response::builder()
        .status(hyper::StatusCode::FOUND)
        .header(hyper::header::LOCATION, redirect_url)
        .body(interface::ResponseBytes::new())
        .map_err(|e| AppError::Unexpected(e.into()))
}

pub async fn router(
    ctx: &crate::context::AppContext,
    req: Request<Incoming>,
    path: &str,
) -> Result<interface::Response, AppError> {
    match (path, req.method().clone()) {
        ("/login", Method::POST) => login(ctx, req).await,
        ("/register", Method::POST) => response(register(ctx, req).await).await,
        ("/logout", _) => logout(ctx, req).await,
        ("/query", Method::GET) => response(query_user(ctx, req).await).await,
        ("/query_self", Method::GET) => response(query_self(ctx, req).await).await,
        ("/settings", Method::GET) => query_settings(ctx, req).await.map(ok_response),
        ("/edit", Method::POST) => response(edit(ctx, req).await).await,
        ("/edit_avatar", Method::POST) => response(edit_avatar(ctx, req).await).await,
        ("/remove_avatar", Method::POST) => response(remove_avatar(ctx, req).await).await,
        ("/update_settings", Method::POST) => response(update_settings(ctx, req).await).await,
        ("/update_settings", Method::PUT) => response(update_settings(ctx, req).await).await,
        ("/update_settings", Method::PATCH) => {
            response(partial_update_settings(ctx, req).await).await
        }
        ("/check_username", Method::GET) => response(check_username_exists(ctx, req).await).await,
        ("/check_email", Method::GET) => response(check_email_exists(ctx, req).await).await,
        ("/reset_password", Method::POST) => response(reset_password(ctx, req).await).await,
        ("/reset_password_token_check", Method::GET) => {
            response(reset_password_token_check(ctx, req).await).await
        }
        ("/reset_password_confirm", Method::POST) => {
            response(reset_password_confirm(ctx, req).await).await
        }
        ("/discourse/start", Method::GET) => discourse_login(ctx, req).await,
        ("/discourse/start", Method::POST) => discourse_login(ctx, req).await,
        ("/verify_email", Method::GET) => response(verify_email(ctx, req).await).await,
        ("/resend_email_verification", Method::POST) => {
            response(resend_email_verification(ctx, req).await).await
        }
        ("/email_verification_status", Method::GET) => {
            response(check_email_verification_status(ctx, req).await).await
        }
        ("/request_email_change", Method::POST) => {
            response(request_email_change(ctx, req).await).await
        }
        ("/confirm_email_change", Method::POST) => {
            response(confirm_email_change(ctx, req).await).await
        }
        _ => missing(),
    }
}

#[cfg(test)]
mod tests {
    use super::is_image;

    #[test]
    fn avatar_accepts_compressed_webp_and_rejects_other_types() {
        for mime in ["image/png", "image/gif", "image/jpeg", "image/webp"] {
            assert!(is_image(&Some(mime.to_string())), "{mime}");
        }
        assert!(!is_image(&Some("image/svg+xml".to_string())));
        assert!(!is_image(&None));
    }
}
