use std::collections::HashMap;

use super::api::{
    CreateSpace, EditSpace, EditSpaceIcon, EditSpaceScope, EnsureSpaceScope, QuerySpace,
    SpaceWithRelated,
};
use super::{AccessPolicy, resolve_resource_access_context};
use super::{Space, SpaceMember};
use crate::channels::models::Member;
use crate::channels::{Channel, ChannelMember, ChannelType};
use crate::committed_changes::CommittedChanges;
use crate::context::SpaceList;
use crate::csrf::{authenticate, authenticate_optional};
use crate::error::{AppError, Find, ValidationFailed};
use crate::events::models::space_users_status;
use crate::events::{StatusMap, Update};
use crate::interface::{self, IdQuery, Response, missing, ok_response, parse_query, response};
use crate::media::models::{Media, is_allowed_image_type};
use crate::rate_limit;
use crate::scopes::models::{Scope, SpaceScope};
use crate::spaces::api::{JoinSpace, KickFromSpace, SearchParams, SpaceScopes, SpaceWithMember};
use crate::spaces::models::{SpaceMemberWithUser, SpaceRecord};
use crate::users::User;
use arc_swap::ArcSwap;
use governor::{DefaultKeyedRateLimiter, RateLimiter};
use hyper::Request;
use hyper::body::Body;
use std::sync::LazyLock;
use uuid::Uuid;

const MAX_ICON_BYTES: i32 = 1024 * 1024;

static CREATE_SPACE_LIMITER: LazyLock<DefaultKeyedRateLimiter<Uuid>> = LazyLock::new(|| {
    RateLimiter::keyed(rate_limit::per_hour(rate_limit::CREATE_SPACE_USER_PER_HOUR))
});

pub fn start_rate_limiter_cleanup() {
    rate_limit::start_cleanup_task(
        || {
            CREATE_SPACE_LIMITER.retain_recent();
        },
        || {
            CREATE_SPACE_LIMITER.shrink_to_fit();
        },
    );
}

async fn list(
    ctx: &crate::context::AppContext,
    _req: Request<impl Body>,
) -> Result<Vec<Space>, AppError> {
    async fn init_spaces(ctx: &crate::context::AppContext) -> ArcSwap<SpaceList> {
        let spaces = Space::all(&ctx.db).await.unwrap_or_default();
        ArcSwap::new(std::sync::Arc::new(SpaceList {
            spaces,
            instant: std::time::Instant::now(),
        }))
    }

    // Intentional short-window local cache for `/spaces/list`.
    // We do not actively invalidate this on create/edit/delete; callers can
    // observe up to ~10s staleness in exchange for lower read pressure.
    let space_list_lock = ctx.space_list_cache.get_or_init(|| init_spaces(ctx)).await;

    {
        let space_list = space_list_lock.load();
        if !space_list.spaces.is_empty() && space_list.instant.elapsed().as_secs() < 10 {
            return Ok(space_list.spaces.clone());
        }
    }
    let spaces = Space::all(&ctx.db).await?;
    let space_list = SpaceList {
        spaces: spaces.clone(),
        instant: std::time::Instant::now(),
    };
    space_list_lock.store(std::sync::Arc::new(space_list));
    Ok(spaces)
}

async fn query(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<Space, AppError> {
    let QuerySpace { id, token } = parse_query(req.uri())?;
    let snapshot = ctx
        .space_store
        .authoritative_snapshot(id)
        .await
        .ok()
        .flatten();
    let space = if let Some(snapshot) = &snapshot {
        metrics::counter!("boluo_server_space_runtime_read_total", "result" => "hit").increment(1);
        snapshot.space()
    } else {
        metrics::counter!("boluo_server_space_runtime_read_total", "result" => "fallback")
            .increment(1);
        Space::get_by_id(&ctx.db, &id).await?.or_not_found()?
    };
    if space.is_public || space.allow_spectator {
        return Ok(space);
    }
    if let Some(token) = token {
        if token == space.invite_token {
            return Ok(space);
        }
    }
    let session = authenticate(ctx, &req).await?;
    let is_member = if let Some(snapshot) = snapshot {
        snapshot.space_members().contains_key(&session.user_id)
    } else {
        SpaceMember::get(&ctx.db, &session.user_id, &id)
            .await?
            .is_some()
    };
    if !is_member {
        tracing::warn!(
            event = "space.access.membership_required",
            space_id = %id,
            user_id = %session.user_id,
            "A non-member tries to query space"
        );
        return Err(AppError::NoPermission(
            "You are not a member of this space".to_string(),
        ));
    };
    Ok(space)
}

pub async fn space_related(
    ctx: &crate::context::AppContext,
    id: &Uuid,
) -> Result<SpaceWithRelated, AppError> {
    if let Ok(Some(snapshot)) = ctx.space_store.authoritative_snapshot(*id).await {
        metrics::counter!("boluo_server_space_runtime_read_total", "result" => "hit").increment(1);
        let space = snapshot.space();
        let space_members: Vec<_> = snapshot.space_members().values().cloned().collect();
        let mut channels: Vec<_> = snapshot.channels().values().cloned().collect();
        channels.sort_unstable_by_key(|channel| channel.created);
        let channel_members = snapshot
            .channel_members()
            .iter()
            .map(|(channel_id, members)| {
                let mut members: Vec<_> = members.values().cloned().collect();
                members.sort_unstable_by_key(|member| member.join_date);
                (*channel_id, members)
            })
            .collect();
        drop(snapshot);

        let mut users =
            User::get_by_id_list(&ctx.db, space_members.iter().map(|member| member.user_id))
                .await?;
        let members = space_members
            .into_iter()
            .filter_map(|member| {
                let user_id = member.user_id;
                users.remove(&user_id).map(|user| {
                    (
                        user_id,
                        SpaceMemberWithUser {
                            space: member,
                            user,
                        },
                    )
                })
            })
            .collect();
        let users_status = space_users_status(space.id).await.unwrap_or_default();
        return Ok(SpaceWithRelated {
            space,
            members,
            channels,
            users_status,
            channel_members,
        });
    }
    metrics::counter!("boluo_server_space_runtime_read_total", "result" => "fallback").increment(1);
    let (space, members, channels, channel_members) = {
        let mut conn = ctx.db.acquire().await?;
        let space = Space::get_by_id(&mut *conn, id).await?.or_not_found()?;
        let members = SpaceMemberWithUser::get_by_space(&mut *conn, id).await?;
        let channels = Channel::get_by_space(&mut *conn, id).await?;
        let channel_ids: Vec<_> = channels.iter().map(|channel| channel.id).collect();
        let channel_members = Member::get_by_channels(&mut *conn, space.id, &channel_ids).await?;
        let channel_members = channel_members
            .into_iter()
            .map(|(channel_id, members)| {
                (
                    channel_id,
                    members.into_iter().map(|member| member.channel).collect(),
                )
            })
            .collect();
        (space, members, channels, channel_members)
    };
    let users_status = space_users_status(space.id).await.unwrap_or_default();
    Ok(SpaceWithRelated {
        space,
        members,
        channels,
        users_status,
        channel_members,
    })
}

async fn query_with_related(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<SpaceWithRelated, AppError> {
    let IdQuery { id } = parse_query(req.uri())?;
    space_related(ctx, &id).await
}

async fn token(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<Uuid, AppError> {
    let session = authenticate(ctx, &req).await?;
    let IdQuery { id } = parse_query(req.uri())?;
    if let Some(snapshot) = ctx
        .space_store
        .loaded_authoritative_snapshot_after_wait(id)
        .await
    {
        let is_admin = snapshot
            .space_members()
            .get(&session.user_id)
            .is_some_and(|member| member.is_admin);
        if !is_admin {
            return Err(AppError::NoPermission(
                "Only admins can get space invitation token".to_string(),
            ));
        }
        return Ok(snapshot.space_record().invite_token);
    }
    let mut conn = ctx.db.acquire().await?;
    let is_admin = SpaceMember::get(&mut *conn, &session.user_id, &id)
        .await?
        .map(|space_member| space_member.is_admin)
        .unwrap_or(false);
    if !is_admin {
        tracing::warn!(
            event = "space.invitation.read_admin_required",
            space_id = %id,
            user_id = %session.user_id,
            "A non-admin tries to get invitation token"
        );
        return Err(AppError::NoPermission(
            "Only admins can get space invitation token".to_string(),
        ));
    }
    Space::get_token(&mut *conn, &id).await.map_err(Into::into)
}

async fn refresh_token(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<Uuid, AppError> {
    let session = authenticate(ctx, &req).await?;
    let IdQuery { id } = parse_query(req.uri())?;
    let mutation = ctx.space_store.acquire_mutation(id).await?;
    let mut trans = ctx.db.begin().await?;
    let is_admin = SpaceMember::get(&mut *trans, &session.user_id, &id)
        .await?
        .map(|space_member| space_member.is_admin)
        .unwrap_or(false);
    if !is_admin {
        tracing::warn!(
            event = "space.invitation.refresh_admin_required",
            space_id = %id,
            user_id = %session.user_id,
            "A non-admin tries to refresh invitation token"
        );
        return Err(AppError::NoPermission(
            "Only admins can refresh space invitation token".to_string(),
        ));
    }
    let token = Space::refresh_token(&mut *trans, &id).await?;
    let mutation = mutation.commit(trans).await?;
    let mut changes = CommittedChanges::default();
    changes.space_invite_token_updated(id, token);
    changes.apply_with_mutation(ctx, &mutation).await;
    Ok(token)
}

async fn my_spaces(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<Vec<SpaceWithMember>, AppError> {
    let session = authenticate(ctx, &req).await?;
    let members = SpaceMember::get_by_user_with_cache(&ctx.db, session.user_id).await?;
    let Some(user) = User::get_by_id_with_cache(&ctx.db, &session.user_id).await? else {
        return Ok(Vec::new());
    };
    let mut loaded = HashMap::new();
    let mut missing = Vec::new();
    for member in &members {
        if let Some(snapshot) = ctx.space_store.loaded_snapshot_maybe_stale(member.space_id)
            && let Some(snapshot_member) = snapshot.space_members().get(&session.user_id)
        {
            loaded.insert(member.space_id, (snapshot.space(), snapshot_member.clone()));
        } else {
            missing.push(member.space_id);
        }
    }
    let mut spaces = if missing.is_empty() {
        HashMap::new()
    } else {
        Space::get_by_id_list(&ctx.db, missing.into_iter()).await?
    };
    let mut result: Vec<_> = members
        .into_iter()
        .filter_map(|member| {
            let (space, member) = loaded
                .remove(&member.space_id)
                .or_else(|| spaces.remove(&member.space_id).map(|space| (space, member)))?;
            Some(SpaceWithMember {
                space,
                member,
                user: user.clone(),
            })
        })
        .collect();
    result.sort_unstable_by_key(|item| std::cmp::Reverse(item.space.latest_activity));
    Ok(result)
}

async fn search(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<Vec<Space>, AppError> {
    let SearchParams { search } = parse_query(req.uri()).unwrap();
    Space::search(&ctx.db, search).await.map_err(Into::into)
}

async fn create_transactional<F>(
    ctx: &crate::context::AppContext,
    user_id: Uuid,
    payload: CreateSpace,
    before_commit: F,
) -> Result<SpaceWithMember, AppError>
where
    F: std::future::Future<Output = ()>,
{
    let CreateSpace {
        name,
        password,
        description,
        default_dice_type,
        first_channel_name,
        first_channel_type,
    } = payload;

    let mut trans = ctx.db.begin().await?;
    let default_dice_type = default_dice_type.as_deref();
    let user = User::get_by_id(&mut *trans, &user_id)
        .await?
        .ok_or(AppError::NotFound("user"))?;
    let space = Space::create(
        &mut *trans,
        name,
        &user.id,
        description,
        password,
        default_dice_type,
    )
    .await?;
    let member = SpaceMember::add_admin(&mut *trans, &user.id, &space.id).await?;
    let _type = first_channel_type.unwrap_or(ChannelType::OutOfGame);
    let channel = Channel::create(
        &mut *trans,
        &space.id,
        &first_channel_name,
        true,
        default_dice_type,
        _type,
    )
    .await?;
    assert_eq!(channel.r#type, _type);
    let channel_member =
        ChannelMember::add_user(&mut *trans, user.id, channel.id, "", true).await?;
    before_commit.await;
    trans.commit().await?;
    let mut changes = CommittedChanges::default();
    changes.space_created(&space);
    changes.space_member_added(&member);
    changes.channel_created(&channel);
    changes.channel_member_added(space.id, &channel_member);
    changes.apply_with_context(ctx).await;
    tracing::info!(space_id = %space.id, creator = %user.id, "A space ({}) was just created", space.name);
    Ok(SpaceWithMember {
        space,
        member,
        user,
    })
}

async fn create(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<SpaceWithMember, AppError> {
    let session = authenticate(ctx, &req).await?;
    CREATE_SPACE_LIMITER
        .check_key(&session.user_id)
        .map_err(|_| AppError::LimitExceeded("Too many spaces, please try again later."))?;
    let payload = interface::parse_body::<CreateSpace>(req).await?;
    create_transactional(ctx, session.user_id, payload, std::future::ready(())).await
}

async fn edit(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<Space, AppError> {
    let session = authenticate(ctx, &req).await?;
    let EditSpace {
        space_id,
        name,
        description,
        default_dice_type,
        explorable,
        is_public,
        allow_spectator,
        grant_admins,
        remove_admins,
        grant_game_masters,
        remove_game_masters,
    }: EditSpace = interface::parse_body(req).await?;

    let mutation = ctx.space_store.acquire_mutation(space_id).await?;
    let mut trans = ctx.db.begin().await?;

    let Some(space) = SpaceRecord::get_by_id(&mut *trans, &space_id).await? else {
        return Err(AppError::NotFound("space"));
    };

    let space_member = SpaceMember::get(&mut *trans, &session.user_id, &space_id)
        .await
        .or_no_permission()?;
    if !space_member.is_admin && space.owner_id != session.user_id {
        tracing::warn!(
            event = "space.edit.admin_required",
            space_id = %space_id,
            user_id = %session.user_id,
            "A non-admin tries to edit space"
        );
        return Err(AppError::NoPermission(
            "Only admins can edit space".to_string(),
        ));
    }
    let space = Space::edit(
        &mut *trans,
        space_id,
        name,
        description,
        default_dice_type,
        explorable,
        is_public,
        allow_spectator,
    )
    .await?
    .ok_or_else(|| unexpected!("No such space found."))?;

    let mut changed_members = Vec::new();
    if space.owner_id == session.user_id {
        for user_id in grant_admins.iter() {
            if let Some(member) =
                SpaceMember::set_admin(&mut *trans, user_id, &space_id, true).await?
            {
                changed_members.push(member);
            }
        }
        for user_id in remove_admins.iter() {
            if user_id != &space.owner_id {
                if let Some(member) =
                    SpaceMember::set_admin(&mut *trans, user_id, &space_id, false).await?
                {
                    changed_members.push(member);
                }
            }
        }
        for user_id in grant_game_masters.iter() {
            if let Some(member) =
                SpaceMember::set_game_master(&mut *trans, user_id, &space_id, true).await?
            {
                changed_members.push(member);
            }
        }
        for user_id in remove_game_masters.iter() {
            if let Some(member) =
                SpaceMember::set_game_master(&mut *trans, user_id, &space_id, false).await?
            {
                changed_members.push(member);
            }
        }
    }
    let mutation = mutation.commit(trans).await?;
    let mut changes = CommittedChanges::default();
    changes.space_updated(&space);
    for member in &changed_members {
        changes.space_member_changed(member);
    }
    changes.apply_with_mutation(ctx, &mutation).await;

    Update::space_updated(ctx, space_id);
    Ok(space)
}

async fn edit_icon(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<Space, AppError> {
    let session = authenticate(ctx, &req).await?;
    let payload = interface::parse_body(req).await?;
    edit_space_icon(ctx, session.user_id, payload).await
}

async fn edit_space_icon(
    ctx: &crate::context::AppContext,
    user_id: Uuid,
    EditSpaceIcon { space_id, icon_id }: EditSpaceIcon,
) -> Result<Space, AppError> {
    let mutation = ctx.space_store.acquire_mutation(space_id).await?;
    let mut trans = ctx.db.begin().await?;
    ensure_space_manager(&mut trans, space_id, user_id).await?;
    if let Some(icon_id) = icon_id {
        let media = Media::get_by_id(&mut *trans, &icon_id)
            .await
            .or_not_found()?;
        if media.uploader_id != user_id {
            return Err(AppError::NoPermission(
                "Only the uploader can use this Media as a space icon".to_string(),
            ));
        }
        if !is_allowed_image_type(&media.mime_type) {
            return Err(ValidationFailed("Incorrect File Format").into());
        }
        if media.size > MAX_ICON_BYTES {
            return Err(ValidationFailed("Space icon must be at most 1MB.").into());
        }
    }
    let space = Space::set_icon(&mut *trans, space_id, icon_id)
        .await?
        .or_not_found()?;
    let mutation = mutation.commit(trans).await?;
    let mut changes = CommittedChanges::default();
    changes.space_updated(&space);
    changes.apply_with_mutation(ctx, &mutation).await;

    Update::space_updated(ctx, space_id);
    Ok(space)
}

async fn join(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<SpaceWithMember, AppError> {
    let session = authenticate(ctx, &req).await?;
    let JoinSpace { space_id, token } = parse_query(req.uri())?;
    let user_id = &session.user_id;
    let user = User::get_by_id_with_cache(&ctx.db, user_id)
        .await?
        .ok_or_else(|| unexpected!("No such user found."))?;

    let mutation = ctx.space_store.acquire_mutation(space_id).await?;
    let mut trans = ctx.db.begin().await?;

    let space = Space::get_by_id(&mut *trans, &space_id)
        .await?
        .or_not_found()?;
    if !space.is_public && token != Some(space.invite_token) && space.owner_id != session.user_id {
        tracing::warn!(
            event = "space.join.token_missing",
            space_id = %space_id,
            user_id = %session.user_id,
            "A user tries to join group without token"
        );
        return Err(AppError::NoPermission(
            "You have no permission to join this space".to_string(),
        ));
    }
    let member = if &space.owner_id == user_id {
        SpaceMember::add_admin(&mut *trans, user_id, &space_id).await?
    } else {
        SpaceMember::add_user(&mut *trans, user_id, &space_id).await?
    };
    let mutation = mutation.commit(trans).await?;
    let mut changes = CommittedChanges::default();
    changes.space_member_added(&member);
    changes.apply_with_mutation(ctx, &mutation).await;
    Update::space_updated(ctx, space_id);
    Ok(SpaceWithMember {
        space,
        member,
        user,
    })
}

async fn leave(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<bool, AppError> {
    let session = authenticate(ctx, &req).await?;
    let IdQuery { id } = parse_query(req.uri())?;

    let mutation = ctx.space_store.acquire_mutation(id).await?;
    let mut trans = ctx.db.begin().await?;
    let channel_ids = SpaceMember::remove_user(&mut trans, session.user_id, id).await?;
    let mutation = mutation.commit(trans).await?;
    let mut changes = CommittedChanges::default();
    changes.space_member_removed(id, session.user_id, channel_ids);
    changes.apply_with_mutation(ctx, &mutation).await;
    Update::space_updated(ctx, id);
    Ok(true)
}

async fn kick(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<HashMap<Uuid, SpaceMemberWithUser>, AppError> {
    let session = authenticate(ctx, &req).await?;
    let KickFromSpace { space_id, user_id } = parse_query(req.uri())?;

    let mutation = ctx.space_store.acquire_mutation(space_id).await?;
    let mut trans = ctx.db.begin().await?;
    let Some(space) = SpaceRecord::get_by_id(&mut *trans, &space_id).await? else {
        return Err(AppError::NotFound("space"));
    };
    let my_member = SpaceMember::get(&mut *trans, &session.user_id, &space_id)
        .await
        .or_not_found()?;
    let member_to_kick = SpaceMember::get(&mut *trans, &user_id, &space_id)
        .await
        .or_not_found()?;
    if member_to_kick.is_admin && space.owner_id != session.user_id {
        return Err(AppError::BadRequest("Can't kick admin".to_string()));
    }
    if !my_member.is_admin && space.owner_id != session.user_id {
        tracing::warn!(
            event = "space.member.kick_admin_required",
            space_id = %space_id,
            user_id = %session.user_id,
            "A non-admin tries to kick"
        );
        return Err(AppError::NoPermission(
            "Only admins can kick members".to_string(),
        ));
    }
    let channel_ids = SpaceMember::remove_user(&mut trans, user_id, space_id).await?;
    let mutation = mutation.commit(trans).await?;
    let mut changes = CommittedChanges::default();
    changes.space_member_removed(space_id, user_id, channel_ids);
    changes.apply_with_mutation(ctx, &mutation).await;
    Update::space_updated(ctx, space_id);
    Ok(SpaceMemberWithUser::get_by_space(&ctx.db, &space_id).await?)
}

async fn my_space_member(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<Option<SpaceMember>, AppError> {
    let session = if let Ok(session) = authenticate(ctx, &req).await {
        session
    } else {
        return Ok(None);
    };
    let IdQuery { id } = parse_query(req.uri())?;
    if let Some(snapshot) = ctx.space_store.loaded_snapshot_maybe_stale(id) {
        return Ok(snapshot.space_members().get(&session.user_id).cloned());
    }
    let my_space_members = SpaceMember::get_by_user_with_cache(&ctx.db, session.user_id).await?;
    Ok(my_space_members
        .into_iter()
        .find(|space_member| space_member.space_id == id))
}

async fn members(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<HashMap<Uuid, SpaceMemberWithUser>, AppError> {
    let IdQuery { id } = parse_query(req.uri())?;
    if let Some(snapshot) = ctx.space_store.loaded_snapshot_maybe_stale(id) {
        let mut users =
            User::get_by_id_list(&ctx.db, snapshot.space_members().keys().copied()).await?;
        return Ok(snapshot
            .space_members()
            .values()
            .filter_map(|member| {
                users.remove(&member.user_id).map(|user| {
                    (
                        member.user_id,
                        SpaceMemberWithUser {
                            space: member.clone(),
                            user,
                        },
                    )
                })
            })
            .collect());
    }
    let mut conn = ctx.db.acquire().await?;
    SpaceMemberWithUser::get_by_space(&mut *conn, &id)
        .await
        .map_err(Into::into)
}

async fn users_status(req: Request<impl Body>) -> Result<StatusMap, AppError> {
    let IdQuery { id: space_id } = parse_query(req.uri())?;
    // TODO: permission check
    let users_status = space_users_status(space_id).await.unwrap_or_default();
    Ok(users_status)
}

async fn delete(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<Space, AppError> {
    let IdQuery { id } = parse_query(req.uri())?;
    let session = authenticate(ctx, &req).await?;
    let mutation = ctx.space_store.acquire_mutation(id).await?;
    let mut trans = ctx.db.begin().await?;
    let space = Space::get_by_id(&mut *trans, &id).await.or_not_found()?;
    if space.owner_id == session.user_id {
        let member_user_ids = Space::delete(&mut trans, id)
            .await?
            .ok_or(AppError::NotFound("space"))?;
        let mutation = mutation.commit(trans).await?;
        let mut changes = CommittedChanges::default();
        changes.space_deleted(id, member_user_ids);
        changes.apply_with_mutation(ctx, &mutation).await;
        tracing::info!("A space ({}) was deleted", space.id);
        return Ok(space);
    }
    tracing::warn!(
        event = "space.delete.admin_required",
        "The user {} failed to try delete a space {}",
        session.user_id,
        space.id
    );
    Err(AppError::NoPermission(
        "You are not the owner of this space".to_string(),
    ))
}

async fn space_settings(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<serde_json::Value, AppError> {
    let IdQuery { id } = parse_query(req.uri())?;
    // TODO: check whether the user is a member of the space
    if let Some(snapshot) = ctx.space_store.loaded_snapshot_maybe_stale(id) {
        return Ok(snapshot.settings().clone());
    }
    let extension = Space::get_settings(&ctx.db, id).await?;
    Ok(extension)
}

async fn update_settings(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<serde_json::Value, AppError> {
    let session = authenticate(ctx, &req).await?;
    let IdQuery { id } = parse_query(req.uri())?;
    let settings: serde_json::Value = interface::parse_body(req).await?;
    if !settings.is_object() {
        return Err(AppError::BadRequest("Invalid settings".to_string()));
    }
    let mutation = ctx.space_store.acquire_mutation(id).await?;
    let mut trans = ctx.db.begin().await?;

    let Some(space) = SpaceRecord::get_by_id(&mut *trans, &id).await? else {
        return Err(AppError::NotFound("space"));
    };

    let is_admin = SpaceMember::get(&mut *trans, &session.user_id, &id)
        .await?
        .map(|space_member| space_member.is_admin)
        .unwrap_or(false);
    if !is_admin && space.owner_id != session.user_id {
        tracing::warn!(
            event = "space.settings.admin_required",
            space_id = %id,
            user_id = %session.user_id,
            "A non-admin tries to update settings"
        );
        return Err(AppError::NoPermission(
            "Only admins can update space settings".to_string(),
        ));
    }
    Space::put_settings(&mut *trans, id, &settings).await?;
    let mutation = mutation.commit(trans).await?;
    let mut changes = CommittedChanges::default();
    changes.space_settings_updated(id, settings.clone());
    changes.apply_with_mutation(ctx, &mutation).await;
    Ok(settings)
}

async fn scopes(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<SpaceScopes, AppError> {
    let session = authenticate_optional(ctx, &req).await?;
    let IdQuery { id } = parse_query(req.uri())?;
    visible_space_scopes(ctx, id, session.map(|session| session.user_id)).await
}

async fn visible_space_scopes(
    ctx: &crate::context::AppContext,
    id: Uuid,
    user_id: Option<Uuid>,
) -> Result<SpaceScopes, AppError> {
    let space = Space::get_by_id(&ctx.db, &id).await?.or_not_found()?;
    let context = resolve_resource_access_context(ctx, id, None, user_id).await?;
    let main = Scope::get_by_id(&ctx.db, space.scope_id)
        .await?
        .or_not_found()?;
    main.can_view(user_id, context)
        .then_some(())
        .or_no_permission()?;
    let mut purposes = Vec::new();
    for space_scope in SpaceScope::list(&ctx.db, id).await? {
        let context = match space_scope.scope.access_channel_id {
            None => context,
            Some(channel_id) => {
                resolve_resource_access_context(ctx, id, Some(channel_id), user_id).await?
            }
        };
        if space_scope.scope.can_view(user_id, context) {
            purposes.push(space_scope);
        }
    }
    Ok(SpaceScopes { main, purposes })
}

async fn ensure_scope(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<SpaceScope, AppError> {
    let session = authenticate(ctx, &req).await?;
    let payload = interface::parse_body(req).await?;
    ensure_space_scope(ctx, session.user_id, payload).await
}

fn check_space_scope_policy(access_policy: AccessPolicy) -> Result<(), AppError> {
    if matches!(
        access_policy,
        AccessPolicy::Public | AccessPolicy::Collaborative | AccessPolicy::GameMaster
    ) {
        Ok(())
    } else {
        Err(AppError::BadRequest(
            "Space Scopes have no owner, so they cannot use owner-based access policies"
                .to_string(),
        ))
    }
}

async fn ensure_space_manager(
    trans: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    space_id: Uuid,
    user_id: Uuid,
) -> Result<(), AppError> {
    let space = SpaceRecord::get_by_id(&mut **trans, &space_id)
        .await?
        .or_not_found()?;
    let is_admin = SpaceMember::get(&mut **trans, &user_id, &space_id)
        .await?
        .is_some_and(|space_member| space_member.is_admin);
    if !is_admin && space.owner_id != user_id {
        return Err(AppError::NoPermission(
            "Only admins can manage this space".to_string(),
        ));
    }
    Ok(())
}

/// Any member may create a purpose Scope because its access policy is fixed by the purpose.
async fn ensure_space_scope(
    ctx: &crate::context::AppContext,
    user_id: Uuid,
    EnsureSpaceScope { space_id, purpose }: EnsureSpaceScope,
) -> Result<SpaceScope, AppError> {
    let mutation = ctx.space_store.acquire_mutation(space_id).await?;
    let mut trans = ctx.db.begin().await?;
    SpaceMember::get(&mut *trans, &user_id, &space_id)
        .await?
        .or_no_permission()?;
    if let Some(existing) = SpaceScope::get_by_purpose(&mut *trans, space_id, purpose).await? {
        return Ok(existing);
    }
    let space_scope = SpaceScope::create(
        &mut trans,
        space_id,
        purpose,
        purpose.default_access_policy(),
    )
    .await?;
    let mutation = mutation.commit(trans).await?;
    let mut changes = CommittedChanges::default();
    changes.scope_updated(&space_scope.scope);
    changes.apply_with_mutation(ctx, &mutation).await;
    Ok(space_scope)
}

async fn edit_scope(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
) -> Result<SpaceScope, AppError> {
    let session = authenticate(ctx, &req).await?;
    let payload = interface::parse_body(req).await?;
    edit_space_scope(ctx, session.user_id, payload).await
}

async fn edit_space_scope(
    ctx: &crate::context::AppContext,
    user_id: Uuid,
    EditSpaceScope {
        space_id,
        scope_id,
        expected_version,
        access_policy,
    }: EditSpaceScope,
) -> Result<SpaceScope, AppError> {
    check_space_scope_policy(access_policy)?;
    let mutation = ctx.space_store.acquire_mutation(space_id).await?;
    let mut trans = ctx.db.begin().await?;
    ensure_space_manager(&mut trans, space_id, user_id).await?;
    SpaceScope::get(&mut *trans, space_id, scope_id)
        .await?
        .or_not_found()?;
    let space_scope = SpaceScope::update_access_policy(
        &mut trans,
        space_id,
        scope_id,
        expected_version,
        access_policy,
    )
    .await?
    .ok_or_else(|| AppError::Conflict("Space Scope version is stale".to_string()))?;
    let mutation = mutation.commit(trans).await?;
    let mut changes = CommittedChanges::default();
    changes.scope_updated(&space_scope.scope);
    changes.apply_with_mutation(ctx, &mutation).await;
    Ok(space_scope)
}

pub async fn router(
    ctx: &crate::context::AppContext,
    req: Request<impl Body>,
    path: &str,
) -> Result<Response, AppError> {
    use hyper::Method;

    match (path, req.method().clone()) {
        ("/list", Method::GET) => response(list(ctx, req).await).await,
        ("/query", Method::GET) => response(query(ctx, req).await).await,
        ("/users_status", Method::GET) => response(users_status(req).await).await,
        ("/query_with_related", Method::GET) => response(query_with_related(ctx, req).await).await,
        ("/settings", Method::GET) => space_settings(ctx, req).await.map(ok_response),
        ("/update_settings", Method::POST) => update_settings(ctx, req).await.map(ok_response),
        ("/update_settings", Method::PUT) => update_settings(ctx, req).await.map(ok_response),
        ("/token", Method::GET) => token(ctx, req).await.map(ok_response),
        ("/refresh_token", Method::POST) => refresh_token(ctx, req).await.map(ok_response),
        ("/my", Method::GET) => response(my_spaces(ctx, req).await).await,
        ("/search", Method::GET) => response(search(ctx, req).await).await,
        ("/create", Method::POST) => response(create(ctx, req).await).await,
        ("/edit", Method::POST) => response(edit(ctx, req).await).await,
        ("/edit_icon", Method::POST) => response(edit_icon(ctx, req).await).await,
        ("/join", Method::POST) => response(join(ctx, req).await).await,
        ("/leave", Method::POST) => leave(ctx, req).await.map(ok_response),
        ("/kick", Method::POST) => response(kick(ctx, req).await).await,
        ("/my_space_member", Method::GET) => response(my_space_member(ctx, req).await).await,
        ("/members", Method::GET) => response(members(ctx, req).await).await,
        ("/delete", Method::POST) => response(delete(ctx, req).await).await,
        ("/scopes", Method::GET) => response(scopes(ctx, req).await).await,
        ("/ensure_scope", Method::POST) => response(ensure_scope(ctx, req).await).await,
        ("/edit_scope", Method::POST) => response(edit_scope(ctx, req).await).await,
        _ => missing(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::context::AppContext;

    async fn create_test_user(pool: &sqlx::PgPool) -> User {
        let raw = Uuid::new_v4().simple().to_string();
        let username = format!("space_handler_{}", &raw[..8]);
        let email = format!("space_handler_{raw}@example.com");
        User::register(
            pool,
            &email,
            &username,
            "Space Handler Tester",
            "SpaceHandlerPass123!",
        )
        .await
        .expect("failed to create test user")
    }

    async fn create_test_space(pool: &sqlx::PgPool, owner: &User) -> Space {
        let raw = Uuid::new_v4().simple().to_string();
        let space = Space::create(
            pool,
            format!("space_handler_{}", &raw[..8]),
            &owner.id,
            "Space handler test space".to_string(),
            None,
            Some("d20"),
        )
        .await
        .expect("failed to create test space");
        SpaceMember::add_admin(pool, &owner.id, &space.id)
            .await
            .expect("failed to grant owner admin");
        space
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_created_space_is_visible_after_transaction_commit(pool: sqlx::PgPool) {
        let owner = create_test_user(&pool).await;
        let initial_spaces = SpaceMember::get_by_user_with_cache(&pool, owner.id)
            .await
            .expect("failed to prime user spaces cache");
        assert!(initial_spaces.is_empty());

        let (reached_before_commit_tx, reached_before_commit_rx) = tokio::sync::oneshot::channel();
        let (continue_commit_tx, continue_commit_rx) = tokio::sync::oneshot::channel();
        let ctx = AppContext::new(pool.clone(), None);
        let payload = CreateSpace {
            name: format!(
                "space_handler_{}",
                &Uuid::new_v4().simple().to_string()[..8]
            ),
            password: None,
            description: "Space handler transaction test".to_string(),
            default_dice_type: Some("d20".to_string()),
            first_channel_name: "First Channel".to_string(),
            first_channel_type: Some(ChannelType::OutOfGame),
        };
        let create_task = tokio::spawn(async move {
            create_transactional(&ctx, owner.id, payload, async move {
                reached_before_commit_tx
                    .send(())
                    .expect("test receiver was dropped");
                continue_commit_rx
                    .await
                    .expect("commit release sender was dropped");
            })
            .await
        });

        reached_before_commit_rx
            .await
            .expect("space creation did not reach the commit barrier");
        let before_commit = SpaceMember::get_by_user_with_cache(&pool, owner.id)
            .await
            .expect("failed to reload user spaces before commit");
        assert!(
            before_commit.is_empty(),
            "another connection observed an uncommitted space membership"
        );

        continue_commit_tx
            .send(())
            .expect("space creation task was dropped");
        let created = create_task
            .await
            .expect("space creation task panicked")
            .expect("space creation failed");
        let after_commit = SpaceMember::get_by_user_with_cache(&pool, owner.id)
            .await
            .expect("failed to load user spaces after commit");
        assert!(
            after_commit
                .iter()
                .any(|member| member.space_id == created.space.id),
            "the committed space was hidden by a stale user spaces cache"
        );
        let channels = Channel::get_by_space(&pool, &created.space.id)
            .await
            .expect("failed to load the first channel");
        assert_eq!(channels.len(), 1);
        let members = Member::get_by_channel(&pool, created.space.id, channels[0].id)
            .await
            .expect("failed to load first channel members");
        assert!(
            members
                .iter()
                .any(|member| member.channel.user_id == owner.id),
            "the committed channel membership was not applied to mailbox state"
        );
    }

    use crate::scopes::models::SpaceScopePurpose;

    fn space_scope(space_id: Uuid, purpose: SpaceScopePurpose) -> EnsureSpaceScope {
        EnsureSpaceScope { space_id, purpose }
    }

    async fn can_edit(ctx: &AppContext, space_id: Uuid, scope_id: Uuid, user_id: Uuid) -> bool {
        let scope = ctx
            .space_store
            .resolve_scope(space_id, scope_id)
            .await
            .expect("failed to resolve Scope")
            .expect("Scope is missing from the Space runtime");
        crate::entries::handlers::can_edit_scope(ctx, &scope, user_id)
            .await
            .expect("failed to check Scope access")
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_shared_space_scope_lets_members_edit(pool: sqlx::PgPool) {
        let owner = create_test_user(&pool).await;
        let player = create_test_user(&pool).await;
        let outsider = create_test_user(&pool).await;
        let space = create_test_space(&pool, &owner).await;
        SpaceMember::add_user(&pool, &player.id, &space.id)
            .await
            .expect("failed to add player");
        let ctx = AppContext::new(pool.clone(), None);

        let shared = ensure_space_scope(
            &ctx,
            player.id,
            space_scope(space.id, SpaceScopePurpose::Shared),
        )
        .await
        .expect("failed to create shared Scope");
        assert_eq!(shared.scope.access_policy, AccessPolicy::Collaborative);
        let gm = ensure_space_scope(
            &ctx,
            player.id,
            space_scope(space.id, SpaceScopePurpose::Gm),
        )
        .await
        .expect("failed to create GM Scope");
        assert_eq!(gm.scope.access_policy, AccessPolicy::GameMaster);
        assert_eq!(shared.scope.kind, crate::scopes::models::ScopeKind::Space);
        assert_ne!(shared.scope.id, space.scope_id);

        assert!(can_edit(&ctx, space.id, shared.scope.id, player.id).await);
        assert!(!can_edit(&ctx, space.id, shared.scope.id, outsider.id).await);
        assert!(!can_edit(&ctx, space.id, gm.scope.id, player.id).await);
        assert!(!can_edit(&ctx, space.id, space.scope_id, player.id).await);

        let listed = visible_space_scopes(&ctx, space.id, Some(player.id))
            .await
            .expect("failed to list Space Scopes");
        assert_eq!(listed.main.id, space.scope_id);
        assert_eq!(listed.main.access_policy, AccessPolicy::Public);
        assert_eq!(listed.purposes, vec![shared]);
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_ensure_space_scope_is_idempotent_for_members(pool: sqlx::PgPool) {
        let owner = create_test_user(&pool).await;
        let player = create_test_user(&pool).await;
        let outsider = create_test_user(&pool).await;
        let space = create_test_space(&pool, &owner).await;
        SpaceMember::add_user(&pool, &player.id, &space.id)
            .await
            .expect("failed to add player");
        let ctx = AppContext::new(pool.clone(), None);
        let shared = || space_scope(space.id, SpaceScopePurpose::Shared);

        assert!(matches!(
            ensure_space_scope(&ctx, outsider.id, shared()).await,
            Err(AppError::NoPermission(_))
        ));
        let first = ensure_space_scope(&ctx, player.id, shared())
            .await
            .expect("failed to create shared Scope");
        let second = ensure_space_scope(&ctx, owner.id, shared())
            .await
            .expect("failed to get shared Scope");
        assert_eq!(first, second);
    }

    #[test]
    fn space_scope_purpose_rejects_unknown_values() {
        let parse = |purpose: &str| {
            serde_json::from_value::<SpaceScopePurpose>(serde_json::Value::String(
                purpose.to_string(),
            ))
        };
        assert_eq!(parse("shared").unwrap(), SpaceScopePurpose::Shared);
        assert_eq!(parse("gm").unwrap(), SpaceScopePurpose::Gm);
        assert!(parse("main").is_err());
        assert!(parse("maps").is_err());
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_edit_space_scope_access_policy(pool: sqlx::PgPool) {
        let owner = create_test_user(&pool).await;
        let player = create_test_user(&pool).await;
        let space = create_test_space(&pool, &owner).await;
        SpaceMember::add_user(&pool, &player.id, &space.id)
            .await
            .expect("failed to add player");
        let ctx = AppContext::new(pool.clone(), None);
        let created = ensure_space_scope(
            &ctx,
            owner.id,
            space_scope(space.id, SpaceScopePurpose::Shared),
        )
        .await
        .expect("failed to create shared Scope");
        let edit = |expected_version, access_policy| EditSpaceScope {
            space_id: space.id,
            scope_id: created.scope.id,
            expected_version,
            access_policy,
        };

        assert!(matches!(
            edit_space_scope(
                &ctx,
                player.id,
                edit(created.scope.version, AccessPolicy::GameMaster)
            )
            .await,
            Err(AppError::NoPermission(_))
        ));
        assert!(matches!(
            edit_space_scope(
                &ctx,
                owner.id,
                edit(created.scope.version, AccessPolicy::Secret)
            )
            .await,
            Err(AppError::BadRequest(_))
        ));
        let edited = edit_space_scope(
            &ctx,
            owner.id,
            edit(created.scope.version, AccessPolicy::GameMaster),
        )
        .await
        .expect("failed to edit shared Scope");
        assert_eq!(edited.scope.id, created.scope.id);
        assert_eq!(edited.scope.access_policy, AccessPolicy::GameMaster);
        assert_ne!(edited.scope.version, created.scope.version);
        assert!(!can_edit(&ctx, space.id, created.scope.id, player.id).await);
        assert!(
            visible_space_scopes(&ctx, space.id, Some(player.id))
                .await
                .unwrap()
                .purposes
                .is_empty()
        );

        assert!(matches!(
            edit_space_scope(
                &ctx,
                owner.id,
                edit(created.scope.version, AccessPolicy::Collaborative)
            )
            .await,
            Err(AppError::Conflict(_))
        ));
        assert!(matches!(
            edit_space_scope(
                &ctx,
                owner.id,
                EditSpaceScope {
                    space_id: space.id,
                    scope_id: space.scope_id,
                    expected_version: created.scope.version,
                    access_policy: AccessPolicy::Collaborative,
                }
            )
            .await,
            Err(AppError::NotFound(_))
        ));
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_space_scopes_cascade_with_space(pool: sqlx::PgPool) {
        let owner = create_test_user(&pool).await;
        let space = create_test_space(&pool, &owner).await;
        let ctx = AppContext::new(pool.clone(), None);
        let created = ensure_space_scope(
            &ctx,
            owner.id,
            space_scope(space.id, SpaceScopePurpose::Shared),
        )
        .await
        .expect("failed to create shared Scope");

        let mut conn = pool.acquire().await.unwrap();
        sqlx::query("DELETE FROM spaces WHERE id = $1")
            .bind(space.id)
            .execute(&mut *conn)
            .await
            .expect("failed to delete Space");
        assert!(
            crate::scopes::models::Scope::get_by_id(&mut *conn, created.scope.id)
                .await
                .unwrap()
                .is_none()
        );
        assert!(
            SpaceScope::list(&mut *conn, space.id)
                .await
                .unwrap()
                .is_empty()
        );
    }

    async fn create_test_media(
        pool: &sqlx::PgPool,
        uploader: &User,
        mime_type: &str,
        size: i32,
    ) -> Uuid {
        Media::create(
            pool,
            &Uuid::new_v4(),
            mime_type,
            uploader.id,
            "",
            "icon",
            String::new(),
            size,
            "",
        )
        .await
        .expect("failed to create test media")
        .id
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_edit_and_remove_space_icon(pool: sqlx::PgPool) {
        let owner = create_test_user(&pool).await;
        let space = create_test_space(&pool, &owner).await;
        assert_eq!(space.icon_id, None);
        let icon = create_test_media(&pool, &owner, "image/webp", MAX_ICON_BYTES).await;
        let ctx = AppContext::new(pool.clone(), None);
        space_related(&ctx, &space.id)
            .await
            .expect("failed to load the Space runtime");

        for icon_id in [Some(icon), None] {
            let edited = edit_space_icon(
                &ctx,
                owner.id,
                EditSpaceIcon {
                    space_id: space.id,
                    icon_id,
                },
            )
            .await
            .expect("failed to edit icon");
            assert_eq!(edited.icon_id, icon_id);
            let related = space_related(&ctx, &space.id)
                .await
                .expect("failed to query space");
            assert_eq!(related.space.icon_id, icon_id);
            let stored = Space::get_by_id(&pool, &space.id)
                .await
                .expect("failed to load space")
                .expect("space is missing");
            assert_eq!(stored.icon_id, icon_id);
        }
    }

    #[sqlx::test(migrator = "crate::db::MIGRATOR")]
    async fn db_test_edit_space_icon_rejects_invalid_requests(pool: sqlx::PgPool) {
        let owner = create_test_user(&pool).await;
        let player = create_test_user(&pool).await;
        let space = create_test_space(&pool, &owner).await;
        SpaceMember::add_user(&pool, &player.id, &space.id)
            .await
            .expect("failed to add player");
        let players_image = create_test_media(&pool, &player, "image/png", 100).await;
        let svg = create_test_media(&pool, &owner, "image/svg+xml", 100).await;
        let too_large = create_test_media(&pool, &owner, "image/png", MAX_ICON_BYTES + 1).await;
        let ctx = AppContext::new(pool.clone(), None);
        let edit = |user_id, icon_id| {
            edit_space_icon(
                &ctx,
                user_id,
                EditSpaceIcon {
                    space_id: space.id,
                    icon_id,
                },
            )
        };

        assert!(matches!(
            edit(player.id, Some(players_image)).await,
            Err(AppError::NoPermission(_))
        ));
        assert!(matches!(
            edit(player.id, None).await,
            Err(AppError::NoPermission(_))
        ));
        assert!(matches!(
            edit(owner.id, Some(players_image)).await,
            Err(AppError::NoPermission(_))
        ));
        assert!(matches!(
            edit(owner.id, Some(Uuid::new_v4())).await,
            Err(AppError::NotFound(_))
        ));
        for icon_id in [svg, too_large] {
            assert!(matches!(
                edit(owner.id, Some(icon_id)).await,
                Err(AppError::Validation(_))
            ));
        }
    }
}
