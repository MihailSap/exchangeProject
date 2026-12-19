import { listComplaints as listLocalComplaints, resolveComplaint as resolveLocalComplaint, submitComplaint as submitLocalComplaint, subscribeComplaints as subscribeLocalComplaints } from "./local-complaint-api";
import { listServerComplaints, resolveServerComplaint, submitServerComplaint } from "./server-complaint-api";

import type { Complaint, ComplaintDecision, ComplaintInput } from "../model/complaint";

import { dataSources } from "@/src/shared/config/data-sources";

export const listComplaints = dataSources.complaints === "api" ? listServerComplaints : listLocalComplaints;

export function submitComplaint(input: ComplaintInput) {
  return dataSources.complaints === "api" ? submitServerComplaint(input) : submitLocalComplaint(input);
}

export function resolveComplaint(complaint: Complaint, decision: ComplaintDecision) {
  return dataSources.complaints === "api" ? resolveServerComplaint(complaint, decision) : resolveLocalComplaint(complaint.id, decision);
}

export function subscribeComplaints(listener: () => void) {
  return dataSources.complaints === "api" ? () => undefined : subscribeLocalComplaints(listener);
}
