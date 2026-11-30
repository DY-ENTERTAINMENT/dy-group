export type ManagementAgentStatus = { id: string; status: string | null | undefined };

export type ManagementAgentRosterRow = {
  agent_employee_id: string;
  agent_name: string;
  managed_creator_count: number;
};

export type EligibleManagementAgent = { id: string; name: string };

/**
 * Merge current managers with attributed revenue owners in the selected period.
 */
export function getEligibleManagementAgents(
  employees: ManagementAgentStatus[],
  tiktokRows: ManagementAgentRosterRow[],
  douyinRows: ManagementAgentRosterRow[],
  historicalAgents: EligibleManagementAgent[] = [],
): EligibleManagementAgent[] {
  const activeEmployeeIds = new Set(employees.filter((employee) => employee.status === 'active' || employee.status === 'probation').map((employee) => employee.id));
  const agents = new Map<string, EligibleManagementAgent>();

  [...tiktokRows, ...douyinRows].forEach((row) => {
    if (!activeEmployeeIds.has(row.agent_employee_id) || row.managed_creator_count < 1) return;
    if (!agents.has(row.agent_employee_id)) agents.set(row.agent_employee_id, { id: row.agent_employee_id, name: row.agent_name });
  });

  historicalAgents.forEach((agent) => {
    if (activeEmployeeIds.has(agent.id) && !agents.has(agent.id)) agents.set(agent.id, agent);
  });

  return Array.from(agents.values());
}
