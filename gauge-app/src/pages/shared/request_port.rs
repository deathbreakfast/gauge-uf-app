//! Gauge's side of uf-product's `PermissionRequestDialog`: the port over Gauge's server
//! functions, and [`GaugeRequestDialog`], the dialog wired to it for a group or permission page.

use std::sync::Arc;

use gauge::types::{PermissionRequestCreateInput, PermissionRequestTargetKind as GaugeKind};
use leptos::prelude::*;
use uf_product::permissions::{
    PermissionRequestDialog, PermissionRequestDraft, PermissionRequestPort,
    PermissionRequestTarget, PermissionRequestTargetKind, PortFuture, ServiceUserChoice,
};

use crate::server::surfaces::{get_request_reviewers, review_target};
use crate::server::{create_permission_request, list_my_active_service_users, ServiceUserOption};

/// Gauge's kind for the dialog's target kind.
fn gauge_kind(kind: PermissionRequestTargetKind) -> GaugeKind {
    match kind {
        PermissionRequestTargetKind::Group => GaugeKind::Group,
        PermissionRequestTargetKind::Permission => GaugeKind::Permission,
    }
}

/// The create input for what the dialog collected.
fn create_input(draft: PermissionRequestDraft) -> PermissionRequestCreateInput {
    PermissionRequestCreateInput {
        target_kind: gauge_kind(draft.target.kind),
        target_id: draft.target.id,
        reason: draft.reason,
        on_behalf_of: draft.on_behalf_of,
    }
}

fn service_user_choice(option: ServiceUserOption) -> ServiceUserChoice {
    ServiceUserChoice {
        handle: option.handle,
        display_name: option.display_name,
    }
}

/// Sends requests and lists service users through Gauge's server functions.
#[derive(Clone, Copy, Debug, Default)]
pub struct GaugeRequestPort;

impl PermissionRequestPort for GaugeRequestPort {
    fn service_users(&self) -> PortFuture<Vec<ServiceUserChoice>> {
        Box::pin(async {
            list_my_active_service_users()
                .await
                .map(|options| options.into_iter().map(service_user_choice).collect())
                .map_err(|err| err.to_string())
        })
    }

    fn submit(&self, draft: PermissionRequestDraft) -> PortFuture<()> {
        Box::pin(async move {
            create_permission_request(create_input(draft))
                .await
                .map(|_| ())
                .map_err(|err| err.to_string())
        })
    }
}

/// Request access dialog for one group or permission. Reviewers load once it opens.
#[component]
pub fn GaugeRequestDialog(
    /// Whether the dialog is showing.
    open: RwSignal<bool>,
    /// What is asked for.
    #[prop(into)]
    target: Signal<PermissionRequestTarget>,
    /// Service user handle to preselect (from `?for=`).
    #[prop(into)]
    preselect_for: Signal<Option<String>>,
    /// Runs after the request is sent.
    on_sent: Callback<()>,
) -> impl IntoView {
    let reviewers = crate::pages::shared::local_resource(
        move || open.get().then(|| target.get()),
        |target| async move {
            let target = target?;
            let line = get_request_reviewers(vec![review_target(
                &gauge_kind(target.kind),
                &target.id,
            )])
            .await
            .ok()?
            .pop()?;
            (!line.is_empty()).then_some(vec![line])
        },
    );
    let owners = Signal::derive(move || {
        reviewers.get().flatten().unwrap_or_default()
    });
    view! {
        <PermissionRequestDialog
            open=open
            port=Arc::new(GaugeRequestPort)
            target=target
            preselect_for=preselect_for
            owners=owners
            require_reason=true
            on_sent=on_sent
        />
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn draft_maps_to_create_input() {
        let draft = PermissionRequestDraft {
            target: PermissionRequestTarget::group("g1", "Release Captains"),
            reason: "on call".to_string(),
            on_behalf_of: Some("spectra-agent".to_string()),
        };
        let input = create_input(draft);
        assert_eq!(input.target_kind, GaugeKind::Group);
        assert_eq!(input.target_id, "g1");
        assert_eq!(input.reason, "on call");
        assert_eq!(input.on_behalf_of.as_deref(), Some("spectra-agent"));

        let draft = PermissionRequestDraft {
            target: PermissionRequestTarget::permission("p1", "Approve releases"),
            reason: String::new(),
            on_behalf_of: None,
        };
        let input = create_input(draft);
        assert_eq!(input.target_kind, GaugeKind::Permission);
        assert_eq!(input.on_behalf_of, None);
    }

    #[test]
    fn service_user_maps_handle_and_name() {
        let choice = service_user_choice(ServiceUserOption {
            handle: "bot".to_string(),
            display_name: "Bot".to_string(),
        });
        assert_eq!(choice.handle, "bot");
        assert_eq!(choice.display_name, "Bot");
    }
}
