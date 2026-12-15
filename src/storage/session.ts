export interface AgentSessionState {
  tabId: number;
  nonce: string;
  iteration: number;
  status: 'learning' | 'answering' | 'idle';
  startedAt: number;
}

const SESSION_PREFIX = 'agent_session_';

export async function saveAgentSession(state: AgentSessionState): Promise<void> {
  await chrome.storage.session.set({ [`${SESSION_PREFIX}${state.tabId}`]: state });
}

export async function getAgentSession(tabId: number): Promise<AgentSessionState | null> {
  const key = `${SESSION_PREFIX}${tabId}`;
  const res = await chrome.storage.session.get(key);
  return (res[key] as AgentSessionState | undefined) ?? null;
}

export async function clearAgentSession(tabId: number): Promise<void> {
  await chrome.storage.session.remove(`${SESSION_PREFIX}${tabId}`);
}
