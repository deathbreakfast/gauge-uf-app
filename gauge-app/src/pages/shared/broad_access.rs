//! Everyone and Anyone signed in on Gauge's permission pages: the words, the confirmation
//! before a grant, and the page banner.

use leptos::prelude::*;
use uf_product::components::{Body1, List, ListItem};
use uf_product::primitives::{
    Button, ButtonAppearance, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface,
    DialogTitle, Flex, FlexGap, MessageBar, MessageBarIntent, MessageBarLayout,
};

use crate::server::broad::{BroadAccessOptions, BroadAudience};

/// The permission page's broad options, shared with its tabs.
#[derive(Clone, Copy)]
pub struct BroadNow(pub Signal<BroadAccessOptions>);

/// The page's broad options, or none offered when no page provided them.
#[must_use]
pub fn use_broad_now() -> Signal<BroadAccessOptions> {
    use_context::<BroadNow>().map_or_else(|| Signal::derive(BroadAccessOptions::default), |b| b.0)
}

/// The marker by a permission's title: Public wins over Signed in.
#[must_use]
pub fn title_marker(granted: &[BroadAudience]) -> Option<BroadAudience> {
    if granted.contains(&BroadAudience::Everyone) {
        Some(BroadAudience::Everyone)
    } else if granted.contains(&BroadAudience::AnyoneSignedIn) {
        Some(BroadAudience::AnyoneSignedIn)
    } else {
        None
    }
}

/// The broad audience a Gauge principal kind names, if any.
#[must_use]
pub const fn audience_of(kind: &gauge::types::PrincipalKind) -> Option<BroadAudience> {
    match kind {
        gauge::types::PrincipalKind::Everyone => Some(BroadAudience::Everyone),
        gauge::types::PrincipalKind::AnyoneSignedIn => Some(BroadAudience::AnyoneSignedIn),
        _ => None,
    }
}

/// "Make private" or "Stop sharing" for an allow-list row's menu.
#[must_use]
pub const fn remove_menu_label(audience: BroadAudience) -> &'static str {
    match audience {
        BroadAudience::AnyoneSignedIn => "Stop sharing",
        _ => "Make private",
    }
}

/// Asks before taking `audience` off the allow list of `item`; `on_confirm` asks for the code.
#[component]
pub fn RemoveBroadDialog(
    /// Open state.
    open: RwSignal<bool>,
    /// The audience being taken off.
    #[prop(into)]
    audience: Signal<Option<BroadAudience>>,
    /// The permission's name.
    #[prop(into)]
    item: Signal<String>,
    /// Runs on confirm.
    on_confirm: Callback<()>,
) -> impl IntoView {
    let text = move || {
        audience
            .get()
            .map(|a| remove_text(a, &item.get()))
            .unwrap_or_default()
    };
    view! {
        <Dialog open=open>
            <DialogSurface>
                <DialogBody>
                    <DialogTitle>{move || text().0}</DialogTitle>
                    <DialogContent>
                        <div data-testid="gauge-broad-remove">
                            <Body1>{move || text().1}</Body1>
                        </div>
                    </DialogContent>
                    <DialogActions>
                        <Button appearance=ButtonAppearance::Subtle on_click=Callback::new(move |_| open.set(false))>
                            "Cancel"
                        </Button>
                        <Button
                            appearance=ButtonAppearance::Primary
                            attr:data-testid="gauge-broad-remove-confirm"
                            on_click=Callback::new(move |_| on_confirm.run(()))
                        >
                            {move || text().2}
                        </Button>
                    </DialogActions>
                </DialogBody>
            </DialogSurface>
        </Dialog>
    }
}

/// Why Everyone and Anyone signed in are dimmed on a non-View permission.
#[must_use]
pub fn not_view_reason(permission: &str) -> String {
    format!(
        "Only View can go to Everyone and Anyone signed in. {permission} needs a person, service user or group."
    )
}

/// The line under the picker once a broad audience is chosen.
#[must_use]
pub fn chosen_caption(audience: BroadAudience, permission: &str) -> String {
    let who = match audience {
        BroadAudience::AnyoneSignedIn => "Every person signed in to this host",
        _ => "Anyone, including people who aren't signed in,",
    };
    format!(
        "{who} gets {permission}. Only View. Edit and Maintain stay with the people and groups who hold them now. You will confirm on the next screen."
    )
}

/// The confirmation before a grant: headline, what changes, and the button.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Confirmation {
    /// The headline in the warning (Everyone) or info (Anyone signed in) bar.
    pub headline: String,
    /// What changes, one line each.
    pub points: Vec<String>,
    /// The confirm button.
    pub confirm: String,
}

/// What the owner confirms before giving `audience` the permission `item` (checked as `key`).
#[must_use]
pub fn confirmation(audience: BroadAudience, item: &str, key: &str) -> Confirmation {
    let tail = |marker: &str, undo: &str| {
        vec![
            "They can only view. Editing and managing access stay with the people and groups who hold them now.".to_string(),
            format!("{item} shows as {marker} on its allow list, and the change goes in Activity."),
            undo.to_string(),
            "Next, confirm with your authenticator code.".to_string(),
        ]
    };
    match audience {
        BroadAudience::AnyoneSignedIn => {
            let mut points = vec![format!(
                "Anyone with an account passes the {key} check, including people who sign up later."
            )];
            points.extend(tail(
                "Signed in",
                "You can stop sharing it from the allow list.",
            ));
            Confirmation {
                headline: format!(
                    "Every person signed in to this host will be able to see {item}. People who aren't signed in still can't."
                ),
                points,
                confirm: "Share with everyone signed in".to_string(),
            }
        }
        _ => {
            let mut points = vec![format!(
                "Anyone passes the {key} check, so anyone with the link can open what it guards."
            )];
            points.extend(tail(
                "Public",
                "You can make it private again from the allow list.",
            ));
            Confirmation {
                headline: format!(
                    "Anyone, including people who aren't signed in, will be able to see {item}."
                ),
                points,
                confirm: format!("Make {item} public"),
            }
        }
    }
}

/// The confirmation body.
pub fn confirmation_body(audience: BroadAudience, confirmation: Confirmation) -> impl IntoView {
    let intent = match audience {
        BroadAudience::AnyoneSignedIn => MessageBarIntent::Info,
        _ => MessageBarIntent::Warning,
    };
    let points = confirmation
        .points
        .into_iter()
        .map(|point| view! { <ListItem>{point}</ListItem> })
        .collect_view();
    view! {
        <div data-testid="gauge-broad-confirm" data-audience=audience.key()>
            <Flex vertical=true gap=FlexGap::Medium>
                <MessageBar intent=intent layout=MessageBarLayout::Multiline>
                    {confirmation.headline}
                </MessageBar>
                <Body1>"What changes"</Body1>
                <List>{points}</List>
            </Flex>
        </div>
    }
}

/// The page banner on a permission a broad audience holds; Everyone wins.
#[must_use]
pub fn banner_text(granted: &[BroadAudience]) -> Option<(MessageBarIntent, &'static str)> {
    if granted.contains(&BroadAudience::Everyone) {
        Some((
            MessageBarIntent::Warning,
            "Everyone is on this permission's allow list, so people who aren't signed in pass the check too. Take Everyone off the allow list to make it private again.",
        ))
    } else if granted.contains(&BroadAudience::AnyoneSignedIn) {
        Some((
            MessageBarIntent::Info,
            "Anyone signed in is on this permission's allow list, so every signed-in person passes the check. People who aren't signed in don't.",
        ))
    } else {
        None
    }
}

/// The page banner, or nothing.
pub fn banner(granted: &[BroadAudience]) -> impl IntoView {
    banner_text(granted).map(|(intent, text)| {
        view! {
            <div data-testid="gauge-broad-banner">
                <MessageBar intent=intent layout=MessageBarLayout::Multiline>{text}</MessageBar>
            </div>
        }
    })
}

/// What taking `audience` off `item` does, for the remove confirmation.
#[must_use]
pub fn remove_text(audience: BroadAudience, item: &str) -> (String, String, String) {
    match audience {
        BroadAudience::AnyoneSignedIn => (
            format!("Stop sharing {item} with everyone signed in?"),
            format!(
                "Signed-in people lose the access Anyone signed in gave them to {item} straight away. People keep what their own grants give them."
            ),
            "Stop sharing".to_string(),
        ),
        _ => (
            format!("Make {item} private?"),
            format!(
                "People who aren't signed in lose access to {item} straight away. People keep what their own grants give them."
            ),
            format!("Make {item} private"),
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn copy_names_the_item_and_audience_happy() {
        let c = confirmation(
            BroadAudience::Everyone,
            "Larkspur demo books",
            "finance.View",
        );
        assert_eq!(
            c.headline,
            "Anyone, including people who aren't signed in, will be able to see Larkspur demo books."
        );
        assert_eq!(c.confirm, "Make Larkspur demo books public");
        assert!(c.points.iter().any(|p| p.contains("shows as Public")));
        let s = confirmation(BroadAudience::AnyoneSignedIn, "Books", "k");
        assert_eq!(s.confirm, "Share with everyone signed in");
        assert!(s.points.iter().any(|p| p.contains("shows as Signed in")));
        assert_eq!(
            not_view_reason("Edit books"),
            "Only View can go to Everyone and Anyone signed in. Edit books needs a person, service user or group."
        );
        assert_eq!(
            remove_text(BroadAudience::Everyone, "Books").2,
            "Make Books private"
        );
        assert_eq!(
            remove_text(BroadAudience::AnyoneSignedIn, "Books").2,
            "Stop sharing"
        );
    }

    #[test]
    fn banner_only_when_granted_and_everyone_wins_sad() {
        assert!(banner_text(&[]).is_none());
        let both = [BroadAudience::AnyoneSignedIn, BroadAudience::Everyone];
        assert!(banner_text(&both).is_some_and(|b| b.1.starts_with("Everyone is on")));
        assert!(banner_text(&[BroadAudience::AnyoneSignedIn])
            .is_some_and(|b| b.1.starts_with("Anyone signed in")));
    }
}
