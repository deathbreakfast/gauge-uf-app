//! Who reviews a request, in words, from the names Gauge puts on each request row.

use gauge::types::PermissionRequestRowDto;

use crate::pages::shared::words::plain_name;
use crate::server::surfaces::or_list;

/// The reviewers line for `row`: "Sol", "Sol or Ines", "Sol, Ines or Kenji". `None` when Gauge
/// names no reviewer (only Super Users can decide it, or the target is gone).
#[must_use]
pub fn reviewers_line(row: &PermissionRequestRowDto) -> Option<String> {
    let mut names: Vec<String> = Vec::with_capacity(row.reviewer_labels.len());
    for label in &row.reviewer_labels {
        let name = plain_name(label);
        if !name.is_empty() && !names.contains(&name) {
            names.push(name);
        }
    }
    (!names.is_empty()).then(|| or_list(&names))
}
