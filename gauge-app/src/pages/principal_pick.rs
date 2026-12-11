//! Glue between Lepton's [`PersonPicker`](lepton_shell::people::PersonPicker) and Gauge
//! principals: what a pick grants, which rows show disabled, and the permission groups
//! offered beside people.

use gauge::types::{PrincipalKind as GaugeKind, PrincipalRefDto};
use lepton_shell::people::{PickedPrincipal, PickerGroup, PickerOption, PrincipalKind};
use leptos::prelude::*;
use uf_product::components::Body1Strong;
use uf_product::primitives::{
    Badge, BadgeAppearance, BadgeColor, BadgeSize, Flex, FlexAlign, FlexGap,
};
use uf_search_core::SearchSourceItem;

use crate::server::broad::{BroadAccessOptions, BroadAudience};
use crate::server::search_group_options;

/// Header of the caller-supplied group that lists permission groups.
pub const GROUPS_LABEL: &str = "Permission groups";

/// Header of the group that lists Everyone and Anyone signed in.
pub const BROAD_LABEL: &str = "Broad access";

/// The Gauge principal a pick names.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum PickTarget {
    /// A Lepton user id.
    User(String),
    /// A Lepton service user id.
    ServiceUser(String),
    /// A permission group id.
    Group(String),
    /// Everyone or Anyone signed in.
    Broad(BroadAudience),
}

/// What `pick` grants, or `None` for kinds Gauge can't hold (teams, other extra groups).
#[must_use]
pub fn pick_target(pick: &PickedPrincipal) -> Option<PickTarget> {
    let id = pick.id.clone();
    match &pick.kind {
        PrincipalKind::User => Some(PickTarget::User(id)),
        PrincipalKind::ServiceUser => Some(PickTarget::ServiceUser(id)),
        PrincipalKind::Extra(label) if label == GROUPS_LABEL => Some(PickTarget::Group(id)),
        PrincipalKind::Extra(label) if label == BROAD_LABEL => {
            BroadAudience::from_key(&id).map(PickTarget::Broad)
        }
        PrincipalKind::Team | PrincipalKind::Extra(_) => None,
    }
}

/// `principal` as a picker row key, so existing members and owners show disabled.
#[must_use]
pub fn to_picked(principal: &PrincipalRefDto) -> PickedPrincipal {
    let kind = match principal.kind {
        GaugeKind::Group => PrincipalKind::Extra(GROUPS_LABEL.to_string()),
        GaugeKind::Everyone | GaugeKind::AnyoneSignedIn => {
            PrincipalKind::Extra(BROAD_LABEL.to_string())
        }
        GaugeKind::ServiceUser => PrincipalKind::ServiceUser,
        _ => PrincipalKind::User,
    };
    PickedPrincipal {
        kind,
        id: principal.id.clone(),
        label: principal.label.clone(),
        secondary: None,
        image_url: None,
    }
}

/// Permission group search results as one picker group, leaving out `skip` (the group
/// being edited). No results gives no group at all.
#[must_use]
pub fn group_options(items: Vec<SearchSourceItem>, skip: Option<&str>) -> Vec<PickerGroup> {
    let options: Vec<PickerOption> = items
        .into_iter()
        .filter(|item| Some(item.id.as_str()) != skip)
        .map(|item| {
            let label = item.title;
            let chip_text = label.clone();
            PickerOption {
                id: item.id,
                label,
                secondary: item.description.filter(|d| !d.trim().is_empty()),
                chip: ViewFn::from(move || {
                    let chip_text = chip_text.clone();
                    view! {
                        <Badge
                            appearance=BadgeAppearance::Tint
                            color=BadgeColor::Brand
                            size=BadgeSize::Small
                        >
                            {chip_text}
                        </Badge>
                    }
                }),
                kind: None,
            }
        })
        .collect();
    if options.is_empty() {
        Vec::new()
    } else {
        vec![PickerGroup {
            label: GROUPS_LABEL.to_string(),
            options,
            caption: None,
            empty_text: None,
        }]
    }
}

/// The line under a broad audience in the picker.
#[must_use]
pub const fn broad_secondary(audience: BroadAudience) -> &'static str {
    match audience {
        BroadAudience::AnyoneSignedIn => "Every signed-in person",
        _ => "Anyone, signed in or not",
    }
}

/// The Public or Signed in marker.
pub fn broad_marker(audience: BroadAudience) -> impl IntoView {
    let color = match audience {
        BroadAudience::AnyoneSignedIn => BadgeColor::Informative,
        _ => BadgeColor::Warning,
    };
    view! {
        <span data-testid="gauge-broad-marker" data-audience=audience.key()>
            <Badge appearance=BadgeAppearance::Tint color=color size=BadgeSize::Small>
                {audience.marker()}
            </Badge>
        </span>
    }
}

/// The Broad access group for what's typed in `query`: every offered audience before
/// typing, then those whose name matches ("every", "signed", "anyone"). Nothing offered
/// gives no group.
#[must_use]
pub fn broad_group(query: &str, options: &BroadAccessOptions) -> Vec<PickerGroup> {
    let typed = !query.trim().is_empty();
    let options: Vec<PickerOption> = options
        .offered
        .iter()
        .copied()
        .filter(|a| !typed || a.matches_query(query))
        .map(|audience| PickerOption {
            id: audience.key().to_string(),
            label: audience.label().to_string(),
            secondary: Some(broad_secondary(audience).to_string()),
            // The row draws only the chip, so it carries the name as well as the marker.
            chip: ViewFn::from(move || {
                view! {
                    <span data-testid="gauge-broad-option">
                        <Flex align=FlexAlign::Center gap=FlexGap::Small>
                            <Body1Strong>{audience.label()}</Body1Strong>
                            {broad_marker(audience)}
                        </Flex>
                    </span>
                }
            }),
            kind: None,
        })
        .collect();
    if options.is_empty() {
        Vec::new()
    } else {
        vec![PickerGroup {
            label: BROAD_LABEL.to_string(),
            options,
            caption: None,
            empty_text: None,
        }]
    }
}

/// The permission groups a picker offers for what's typed in `query`, leaving out `skip`
/// (the group being edited).
///
/// Searches Gauge's groups on each change of `query` (an empty box lists the first groups
/// by name), so a group past the first page can still be found. The last answer stays up
/// while the next one loads, so the list doesn't blink as you type.
pub fn use_group_search(
    query: RwSignal<String>,
    skip: Signal<Option<String>>,
) -> Signal<Vec<PickerGroup>> {
    let answer = crate::pages::shared::local_resource(
        move || query.get().trim().to_string(),
        |q| async move { search_group_options(q).await },
    );
    let last = RwSignal::new(Vec::<SearchSourceItem>::new());
    Effect::new(move |_| {
        if let Some(Ok(items)) = answer.get() {
            last.set(items);
        }
    });
    Signal::derive(move || group_options(last.get(), skip.get().as_deref()))
}

/// `on_change` for a one-shot picker: runs `act` on the newest pick, then empties the
/// picker so it's ready for the next one.
///
/// The picker calls `on_change` from inside an effect that re-runs at once, which would
/// cancel any task `act` scopes to it. `act` runs under the owner that called
/// `act_on_pick` (the page) instead, so its server call lives as long as the page.
pub fn act_on_pick(
    value: RwSignal<Vec<PickedPrincipal>>,
    act: impl Fn(PickTarget) + Send + Sync + 'static,
) -> Callback<Vec<PickedPrincipal>> {
    let owner = Owner::current();
    Callback::new(move |picks: Vec<PickedPrincipal>| {
        let target = picks.last().and_then(pick_target);
        value.set(Vec::new());
        if let Some(target) = target {
            match &owner {
                Some(owner) => owner.with(|| act(target)),
                None => act(target),
            }
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use gauge::search_sources::PermissionSearchSourceId;

    fn pick(kind: PrincipalKind, id: &str) -> PickedPrincipal {
        PickedPrincipal {
            kind,
            id: id.into(),
            label: id.into(),
            secondary: None,
            image_url: None,
        }
    }

    fn group_item(id: &str, title: &str) -> SearchSourceItem {
        SearchSourceItem {
            source_id: PermissionSearchSourceId::PermissionGroup.as_str().into(),
            id: id.into(),
            title: title.into(),
            description: Some("Readers".into()),
            kind: "group".into(),
            image_url: None,
        }
    }

    #[test]
    fn people_service_users_and_groups_map_to_targets_happy() {
        assert_eq!(
            pick_target(&pick(PrincipalKind::User, "u1")),
            Some(PickTarget::User("u1".into()))
        );
        assert_eq!(
            pick_target(&pick(PrincipalKind::ServiceUser, "s1")),
            Some(PickTarget::ServiceUser("s1".into()))
        );
        assert_eq!(
            pick_target(&pick(PrincipalKind::Extra(GROUPS_LABEL.into()), "g1")),
            Some(PickTarget::Group("g1".into()))
        );
    }

    #[test]
    fn teams_and_other_extras_map_to_nothing_sad() {
        assert_eq!(pick_target(&pick(PrincipalKind::Team, "t1")), None);
        assert_eq!(
            pick_target(&pick(PrincipalKind::Extra("From this event".into()), "x")),
            None
        );
    }

    #[test]
    fn principal_refs_key_like_picker_rows_happy() {
        let group = PrincipalRefDto {
            kind: GaugeKind::Group,
            id: "g1".into(),
            label: "Readers".into(),
            owner_label: None,
        };
        let service_user = PrincipalRefDto {
            kind: GaugeKind::ServiceUser,
            id: "s1".into(),
            label: "agent".into(),
            owner_label: Some("Admin".into()),
        };
        assert_eq!(to_picked(&group).key(), "extra:g1");
        assert_eq!(
            pick_target(&to_picked(&group)),
            Some(PickTarget::Group("g1".into()))
        );
        assert_eq!(to_picked(&service_user).key(), "service_user:s1");
    }

    #[test]
    fn user_ref_is_never_a_group_sad() {
        let user = PrincipalRefDto {
            kind: GaugeKind::User,
            id: "g1".into(),
            label: "Gus".into(),
            owner_label: None,
        };
        assert_eq!(to_picked(&user).key(), "user:g1");
        assert_ne!(to_picked(&user).key(), "extra:g1");
    }

    #[test]
    fn group_options_keep_order_and_skip_current_happy() {
        let groups = group_options(
            vec![
                group_item("a", "Alpha"),
                group_item("b", "Beta"),
                group_item("c", "Gamma"),
            ],
            Some("b"),
        );
        assert_eq!(groups.len(), 1);
        assert_eq!(groups[0].label, GROUPS_LABEL);
        let ids: Vec<_> = groups[0].options.iter().map(|o| o.id.as_str()).collect();
        assert_eq!(ids, ["a", "c"]);
        assert_eq!(groups[0].options[0].secondary.as_deref(), Some("Readers"));
    }

    fn offered(both: bool) -> BroadAccessOptions {
        BroadAccessOptions {
            offered: if both {
                vec![BroadAudience::Everyone, BroadAudience::AnyoneSignedIn]
            } else {
                vec![BroadAudience::Everyone]
            },
            view_eligible: true,
            granted: Vec::new(),
        }
    }

    fn broad_ids(query: &str, options: &BroadAccessOptions) -> Vec<String> {
        broad_group(query, options)
            .first()
            .map(|g| g.options.iter().map(|o| o.id.clone()).collect())
            .unwrap_or_default()
    }

    #[test]
    fn broad_group_lists_offered_and_matches_names_happy() {
        let both = offered(true);
        assert_eq!(broad_ids("", &both), ["everyone", "anyone_signed_in"]);
        assert_eq!(broad_ids("every", &both), ["everyone"]);
        assert_eq!(broad_ids("signed", &both), ["anyone_signed_in"]);
        assert_eq!(broad_ids("anyone", &both), ["everyone", "anyone_signed_in"]);
        assert_eq!(broad_group("", &both)[0].label, BROAD_LABEL);
        assert_eq!(
            pick_target(&pick(PrincipalKind::Extra(BROAD_LABEL.into()), "everyone")),
            Some(PickTarget::Broad(BroadAudience::Everyone))
        );
        let on_list = PrincipalRefDto {
            kind: GaugeKind::Everyone,
            id: "everyone".into(),
            label: "Everyone".into(),
            owner_label: None,
        };
        assert_eq!(to_picked(&on_list).key(), "extra:everyone");
    }

    #[test]
    fn broad_group_hidden_when_off_or_unmatched_sad() {
        assert!(broad_group("", &BroadAccessOptions::default()).is_empty());
        assert!(broad_group("signed", &offered(false)).is_empty());
        assert!(broad_group("ravi", &offered(true)).is_empty());
        assert_eq!(
            pick_target(&pick(PrincipalKind::Extra(BROAD_LABEL.into()), "nobody")),
            None
        );
    }

    #[test]
    fn no_groups_gives_no_picker_group_sad() {
        assert!(group_options(Vec::new(), None).is_empty());
        assert!(group_options(vec![group_item("only", "Only")], Some("only")).is_empty());
    }
}
