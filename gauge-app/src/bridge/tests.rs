//! Unit tests for the resource-access bridge.

use std::collections::HashMap;

use gauge::resource_permissions::{
    owners_group_id, permission_record_id, KindDefaultGroups, ResourceAction,
    ResourceKindDescriptor, UmbrellaPolicy,
};
use gauge::types::{PermissionRequestTargetKind, PrincipalKind as GaugeKind};
use uf_product::access::{owned_resource_ids, PrincipalKind, PrincipalRef, Role};

use super::kinds::{register_resource_kind, registered_resource_kind, ResourceKindEntry};
use super::resource_access::{
    actor_principals, add_grant, entries_from_grants, from_gauge_role, gauge_kind,
    group_by_resource, is_umbrella_group, request_targets, role_from_grants, split_groups,
    to_gauge_role, Grants,
};

const JOB: ResourceKindDescriptor = ResourceKindDescriptor {
    prefix: "test_job",
    display_label: "Test job",
    actions: &[
        ResourceAction::View,
        ResourceAction::Run,
        ResourceAction::Edit,
        ResourceAction::Maintain,
    ],
    umbrella: UmbrellaPolicy::KindWide,
    groups: KindDefaultGroups {
        creators: "test.job.creators",
        viewers: "test.job.viewers",
        editors: "test.job.editors",
        operators: "test.job.operators",
    },
    create_permission: "CreateTestJobs",
};

#[test]
fn roles_round_trip_between_gauge_and_uf_product() {
    for role in [
        Role::View,
        Role::Run,
        Role::ReadUnmasked,
        Role::Edit,
        Role::Owner,
    ] {
        assert_eq!(to_gauge_role(&role).map(from_gauge_role), Some(role));
    }
    assert_eq!(to_gauge_role(&Role::Custom(vec!["Edit".into()])), None);
}

#[test]
fn grants_become_roles() {
    use ResourceAction::{Edit, Maintain, Run, View};
    assert_eq!(role_from_grants(JOB, &[View]), Some(Role::View));
    assert_eq!(role_from_grants(JOB, &[View, Run]), Some(Role::Run));
    assert_eq!(role_from_grants(JOB, &[View, Run, Edit]), Some(Role::Edit));
    assert_eq!(
        role_from_grants(JOB, &[View, Run, Edit, Maintain]),
        Some(Role::Owner)
    );
    assert_eq!(
        role_from_grants(JOB, &[Edit]),
        Some(Role::Custom(vec!["Edit".into()]))
    );
    assert_eq!(role_from_grants(JOB, &[]), None);
}

#[test]
fn umbrella_groups_are_the_kinds_defaults() {
    assert!(is_umbrella_group(JOB, "test.job.viewers"));
    assert!(is_umbrella_group(JOB, "test.job.operators"));
    assert!(!is_umbrella_group(JOB, "test.job.creators"));
    let closed = ResourceKindDescriptor {
        umbrella: UmbrellaPolicy::None,
        ..JOB
    };
    assert!(!is_umbrella_group(closed, "test.job.viewers"));
}

#[test]
fn owner_requests_target_the_owners_group() {
    assert_eq!(
        request_targets(JOB, "nightly", &Role::Owner, &[]).ok(),
        Some(vec![(
            PermissionRequestTargetKind::Group,
            owners_group_id(JOB, "nightly")
        )])
    );
}

#[test]
fn role_requests_target_only_missing_permissions() {
    assert_eq!(
        request_targets(JOB, "nightly", &Role::Edit, &[ResourceAction::View]).ok(),
        Some(vec![
            (
                PermissionRequestTargetKind::Permission,
                permission_record_id(JOB, "nightly", ResourceAction::Run)
            ),
            (
                PermissionRequestTargetKind::Permission,
                permission_record_id(JOB, "nightly", ResourceAction::Edit)
            ),
        ])
    );
}

#[test]
fn requests_refuse_roles_the_kind_lacks() {
    assert!(request_targets(JOB, "nightly", &Role::ReadUnmasked, &[]).is_err());
    assert!(request_targets(JOB, "nightly", &Role::Custom(vec![]), &[]).is_err());
}

#[test]
fn search_splits_teams_from_groups() {
    let managed = HashMap::from([
        ("polaron.team.t1".to_string(), (12, false)),
        ("polaron.team.t2".to_string(), (0, true)),
    ]);
    let groups = vec![
        (
            "polaron.team.t1".to_string(),
            "Billing engineering".to_string(),
        ),
        (
            "polaron.team.t2".to_string(),
            "Payments on-call".to_string(),
        ),
        ("deployers".to_string(), "Deployers".to_string()),
        (
            "rp_owners_test_job_x_1".to_string(),
            "Owners of x".to_string(),
        ),
    ];
    let (teams, plain) = split_groups(groups, &managed);
    assert_eq!(
        teams,
        vec![PrincipalRef {
            kind: PrincipalKind::Team {
                org: None,
                member_count: 12
            },
            id: "polaron.team.t1".into(),
            label: "Billing engineering".into(),
        }]
    );
    assert_eq!(plain.len(), 1);
    assert_eq!(plain[0].id, "deployers");
    assert_eq!(plain[0].kind, PrincipalKind::Group);
}

#[test]
fn teams_and_groups_write_as_gauge_groups() {
    let team = PrincipalRef {
        kind: PrincipalKind::Team {
            org: None,
            member_count: 3,
        },
        id: "polaron.team.t1".into(),
        label: "Team".into(),
    };
    assert_eq!(gauge_kind(&team), GaugeKind::Group);
    let bot = PrincipalRef {
        kind: PrincipalKind::ServiceUser { owner: None },
        id: "bot".into(),
        label: "bot".into(),
    };
    assert_eq!(gauge_kind(&bot), GaugeKind::ServiceUser);
}

#[test]
fn registering_a_kind_again_replaces_it() {
    register_resource_kind(ResourceKindEntry {
        descriptor: JOB,
        app: "First",
        href: |id| format!("/first/{id}"),
        default_owner_group: None,
    });
    register_resource_kind(ResourceKindEntry {
        descriptor: JOB,
        app: "Second",
        href: |id| format!("/second/{id}"),
        default_owner_group: Some("admins"),
    });
    let entry = registered_resource_kind("test_job");
    assert_eq!(entry.map(|e| e.app), Some("Second"));
    assert_eq!(entry.map(|e| (e.href)("x")).as_deref(), Some("/second/x"));
    assert!(registered_resource_kind("unknown_kind").is_none());
}

// ---- owned_by ----------------------------------------------------------------------------

fn dto(kind: GaugeKind, id: &str) -> gauge::types::PrincipalRefDto {
    gauge::types::PrincipalRefDto {
        kind,
        id: id.into(),
        label: id.into(),
        owner_label: None,
    }
}

fn permission(
    name: &str,
    allow: Vec<gauge::types::PrincipalRefDto>,
) -> gauge::types::PermissionDetailDto {
    gauge::types::PermissionDetailDto {
        id: name.into(),
        name: name.into(),
        display_name: name.into(),
        description: String::new(),
        created_by_user_id: String::new(),
        owners_group_id: String::new(),
        domain_id: String::new(),
        domain_name: String::new(),
        created_at: chrono::DateTime::default(),
        allow_list: allow,
        can_request_access: false,
    }
}

fn group(
    id: &str,
    members: Vec<gauge::types::PrincipalRefDto>,
) -> gauge::types::PermissionGroupDetailDto {
    gauge::types::PermissionGroupDetailDto {
        id: id.into(),
        name: id.into(),
        description: String::new(),
        owner_users: Vec::new(),
        members,
        can_request_access: false,
    }
}

fn actor(id: &str) -> PrincipalRef {
    PrincipalRef {
        kind: PrincipalKind::User,
        id: id.into(),
        label: id.into(),
    }
}

#[test]
fn permission_rows_group_by_resource_and_skip_other_kinds() {
    let details = vec![
        permission("test_job.nightly.Edit", vec![]),
        permission("test_job.nightly.Run", vec![]),
        permission("test_job.weekly.View", vec![]),
        permission("other_kind.nightly.Edit", vec![]),
        permission("test_job.nightly.Bogus", vec![]),
    ];
    let grouped = group_by_resource(JOB, &details);
    assert_eq!(grouped.keys().collect::<Vec<_>>(), ["nightly", "weekly"]);
    assert_eq!(grouped["nightly"].len(), 2);
}

#[test]
fn the_actors_principals_include_nested_groups() {
    let groups = vec![
        group("team_a", vec![dto(GaugeKind::User, "noor")]),
        group("parent", vec![dto(GaugeKind::Group, "team_a")]),
        group("elsewhere", vec![dto(GaugeKind::User, "sam")]),
    ];
    let ids: Vec<String> = actor_principals(&actor("noor"), &groups, &HashMap::new())
        .into_iter()
        .map(|p| p.id)
        .collect();
    assert_eq!(ids, ["noor", "team_a", "parent"]);
}

/// The resources `who` owns, from `(resource, action, principal kind, principal id)` grants.
/// An action of `"owner"` is an owners-group member.
fn owned(
    who: &PrincipalRef,
    groups: &[gauge::types::PermissionGroupDetailDto],
    rows: &[(&str, &str, GaugeKind, &str)],
) -> Vec<String> {
    let entry = ResourceKindEntry {
        descriptor: JOB,
        app: "Test",
        href: |id| format!("/jobs/{id}"),
        default_owner_group: Some("test.job.admins"),
    };
    // team_a is a managed team group, as Gauge's group list reports it in production.
    let managed = HashMap::from([("team_a".to_string(), (2, false))]);
    let principals = actor_principals(who, groups, &managed);
    let mut by_resource: std::collections::BTreeMap<&str, Grants> = Default::default();
    for (resource, action, kind, id) in rows {
        let action = JOB.actions.iter().find(|a| a.as_str() == *action).copied();
        add_grant(
            by_resource.entry(resource).or_default(),
            &owners_group_id(JOB, resource),
            &dto(kind.clone(), id),
            action,
        );
    }
    let resources: Vec<(&str, Vec<uf_product::access::AccessEntry>)> = by_resource
        .into_iter()
        .map(|(r, g)| (r, entries_from_grants(&entry, g, &managed)))
        .collect();
    owned_resource_ids(
        resources.iter().map(|(r, e)| (*r, e.as_slice())),
        &principals,
    )
}

#[test]
fn owned_by_counts_direct_owners_and_team_editors_only() {
    let groups = vec![group("team_a", vec![dto(GaugeKind::User, "sam")])];
    let rows = [
        // Noor owns nightly outright (owners-group member).
        ("nightly", "owner", GaugeKind::User, "noor"),
        // Team A can edit weekly; Sam is on Team A.
        ("weekly", "Edit", GaugeKind::Group, "team_a"),
        ("weekly", "Run", GaugeKind::Group, "team_a"),
        ("weekly", "View", GaugeKind::Group, "team_a"),
        // Ines can only run hourly.
        ("hourly", "Run", GaugeKind::User, "ines"),
        ("hourly", "View", GaugeKind::User, "ines"),
        // The default-owner admin group edits and maintains daily.
        ("daily", "Edit", GaugeKind::Group, "test.job.admins"),
        ("daily", "Maintain", GaugeKind::Group, "test.job.admins"),
    ];
    assert_eq!(owned(&actor("noor"), &groups, &rows), ["nightly"]);
    assert_eq!(owned(&actor("sam"), &groups, &rows), ["weekly"]);
    assert!(owned(&actor("ines"), &groups, &rows).is_empty());
    let admin_groups = vec![group("test.job.admins", vec![dto(GaugeKind::User, "root")])];
    assert!(owned(&actor("root"), &admin_groups, &rows).is_empty());
}
