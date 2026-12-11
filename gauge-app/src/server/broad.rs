//! Everyone and Anyone signed in on a permission's allow list.

use leptos::prelude::*;
use serde::{Deserialize, Serialize};
pub use uf_product::access::BroadAudience;

#[cfg(feature = "ssr")]
use super::{map_service_err, require_session, valence_from_ctx};

/// What Give access may offer on one permission, and what it holds now.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct BroadAccessOptions {
    /// Audiences this host's switches allow, Everyone first. Empty hides them.
    pub offered: Vec<BroadAudience>,
    /// Whether the permission is View (the only kind that may go to them).
    pub view_eligible: bool,
    /// Audiences on the allow list now.
    pub granted: Vec<BroadAudience>,
}

#[cfg(feature = "ssr")]
fn to_principal(audience: BroadAudience) -> gauge::broad_access::BroadPrincipal {
    match audience {
        BroadAudience::AnyoneSignedIn => gauge::broad_access::BroadPrincipal::AnyoneSignedIn,
        _ => gauge::broad_access::BroadPrincipal::Everyone,
    }
}

#[cfg(feature = "ssr")]
fn to_audience(principal: gauge::broad_access::BroadPrincipal) -> Option<BroadAudience> {
    match principal {
        gauge::broad_access::BroadPrincipal::Everyone => Some(BroadAudience::Everyone),
        gauge::broad_access::BroadPrincipal::AnyoneSignedIn => Some(BroadAudience::AnyoneSignedIn),
        _ => None,
    }
}

/// A broad refusal in words the error bar shows; anything else goes through the usual map.
#[cfg(feature = "ssr")]
fn map_broad_err(op: &'static str, e: anyhow::Error) -> ServerFnError {
    use gauge::broad_access::BroadAccessError;
    match e.downcast_ref::<BroadAccessError>() {
        Some(BroadAccessError::Disabled { principal }) => ServerFnError::new(format!(
            "validation: Gauge refused the grant because {principal} grants are turned off here. Nothing was changed."
        )),
        Some(BroadAccessError::NotViewOnly { .. }) => ServerFnError::new(
            "validation: Only View can go to Everyone and Anyone signed in. Nothing was changed.",
        ),
        _ => map_service_err(op, e),
    }
}

/// What Give access may offer on `permission_id`, and which broad audiences hold it.
#[uf_product_macros::server]
pub async fn get_broad_access_options(
    /// The permission.
    permission_id: String,
) -> Result<BroadAccessOptions, ServerFnError> {
    let ctx = higgs::Higgs::from_request().await?;
    require_session(&ctx)?;
    let v = valence_from_ctx(&ctx)?;
    let Some(permission) = <gauge::generated::Permission as valence::Model>::get(&permission_id, &v, valence::use_!(r"When an owner opens **Give access** or a permission page in **Gauge**, we **read the permission** to tell whether Everyone or Anyone signed in may hold it. Owners see the choice and a Public or Signed in marker."))
        .await
        .map_err(|e| map_service_err("load permission", e))?
    else {
        return Ok(BroadAccessOptions::default());
    };
    let granted = gauge::service::broad_principals_on(&permission, &v)
        .await
        .map_err(|e| map_service_err("load broad access", e))?
        .into_iter()
        .filter_map(to_audience)
        .collect();
    Ok(BroadAccessOptions {
        offered: gauge::broad_access::current()
            .offered()
            .into_iter()
            .filter_map(to_audience)
            .collect(),
        view_eligible: gauge::broad_access::is_view_eligible(&permission_id, permission.name()),
        granted,
    })
}

/// Give `audience` the permission (View only).
#[uf_product_macros::server(step_up)]
pub async fn add_permission_broad(
    /// The permission.
    permission_id: String,
    /// Everyone or Anyone signed in.
    audience: BroadAudience,
) -> Result<(), ServerFnError> {
    let ctx = higgs::Higgs::from_request().await?;
    require_session(&ctx)?;
    gauge::service::grant_permission_to_broad(
        &permission_id,
        to_principal(audience),
        &valence_from_ctx(&ctx)?,
    )
    .await
    .map_err(|e| map_broad_err("add permission broad", e))
}

/// Take `audience` off the permission's allow list.
#[uf_product_macros::server(step_up)]
pub async fn remove_permission_broad(
    /// The permission.
    permission_id: String,
    /// Everyone or Anyone signed in.
    audience: BroadAudience,
) -> Result<(), ServerFnError> {
    let ctx = higgs::Higgs::from_request().await?;
    require_session(&ctx)?;
    gauge::service::revoke_permission_from_broad(
        &permission_id,
        to_principal(audience),
        &valence_from_ctx(&ctx)?,
    )
    .await
    .map_err(|e| map_broad_err("remove permission broad", e))
}
