export interface GoogleCalendarEvent {
  id: string;
  summary: string;
  description?: string;
  start: { dateTime?: string; date?: string; timeZone?: string };
  end: { dateTime?: string; date?: string; timeZone?: string };
  htmlLink?: string;
}

export interface GoogleTaskList {
  id: string;
  title: string;
}

export interface GoogleTaskItem {
  id: string;
  title: string;
  notes?: string;
  status: 'needsAction' | 'completed';
  due?: string;
  updated?: string;
}

export class WorkspaceAuthError extends Error {
  constructor(message = 'Your Google Workspace session expired. Please sign in again.') {
    super(message);
    this.name = 'WorkspaceAuthError';
  }
}

const CALENDAR_BASE = 'https://www.googleapis.com/calendar/v3';
const TASKS_BASE = 'https://tasks.googleapis.com/tasks/v1';

async function workspaceFetch<T>(
  url: string,
  accessToken: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (res.status === 401) {
    throw new WorkspaceAuthError();
  }

  if (res.status === 204) {
    return {} as T;
  }

  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const errMsg = data?.error?.message || `Google API request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export async function listUpcomingCalendarEvents(
  accessToken: string
): Promise<GoogleCalendarEvent[]> {
  const nowIso = new Date().toISOString();
  const params = new URLSearchParams({
    timeMin: nowIso,
    maxResults: '20',
    singleEvents: 'true',
    orderBy: 'startTime',
  });
  const data = await workspaceFetch<{ items?: GoogleCalendarEvent[] }>(
    `${CALENDAR_BASE}/calendars/primary/events?${params.toString()}`,
    accessToken
  );
  return data.items ?? [];
}

export async function createCalendarEvent(
  accessToken: string,
  payload: {
    summary: string;
    description: string;
    startDateTime: string;
    endDateTime: string;
    timeZone: string;
  }
): Promise<GoogleCalendarEvent> {
  return workspaceFetch<GoogleCalendarEvent>(
    `${CALENDAR_BASE}/calendars/primary/events`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        summary: payload.summary,
        description: payload.description,
        start: {
          dateTime: payload.startDateTime,
          timeZone: payload.timeZone,
        },
        end: {
          dateTime: payload.endDateTime,
          timeZone: payload.timeZone,
        },
      }),
    }
  );
}

export async function deleteCalendarEvent(
  accessToken: string,
  eventId: string
): Promise<void> {
  await workspaceFetch<void>(
    `${CALENDAR_BASE}/calendars/primary/events/${encodeURIComponent(eventId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

export async function listTaskLists(accessToken: string): Promise<GoogleTaskList[]> {
  const data = await workspaceFetch<{ items?: GoogleTaskList[] }>(
    `${TASKS_BASE}/users/@me/lists`,
    accessToken
  );
  return data.items ?? [];
}

export async function createTaskList(
  accessToken: string,
  title: string
): Promise<GoogleTaskList> {
  return workspaceFetch<GoogleTaskList>(`${TASKS_BASE}/users/@me/lists`, accessToken, {
    method: 'POST',
    body: JSON.stringify({ title }),
  });
}

export async function listTasksInList(
  accessToken: string,
  taskListId: string
): Promise<GoogleTaskItem[]> {
  const params = new URLSearchParams({
    showCompleted: 'true',
    showHidden: 'false',
    maxResults: '50',
  });
  const data = await workspaceFetch<{ items?: GoogleTaskItem[] }>(
    `${TASKS_BASE}/lists/${encodeURIComponent(taskListId)}/tasks?${params.toString()}`,
    accessToken
  );
  return data.items ?? [];
}

export async function createTask(
  accessToken: string,
  taskListId: string,
  payload: { title: string; notes?: string; due?: string }
): Promise<GoogleTaskItem> {
  return workspaceFetch<GoogleTaskItem>(
    `${TASKS_BASE}/lists/${encodeURIComponent(taskListId)}/tasks`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function updateTaskStatus(
  accessToken: string,
  taskListId: string,
  taskId: string,
  status: 'needsAction' | 'completed'
): Promise<GoogleTaskItem> {
  return workspaceFetch<GoogleTaskItem>(
    `${TASKS_BASE}/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }
  );
}

export async function deleteTask(
  accessToken: string,
  taskListId: string,
  taskId: string
): Promise<void> {
  await workspaceFetch<void>(
    `${TASKS_BASE}/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}
