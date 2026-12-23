export type CommandJobStatus =
  | 'pending'
  | 'running'
  | 'verifying'
  | 'done'
  | 'failed'
  | 'unconfirmed'
  | 'cancelled'
  | 'demo';

export interface CommandStatusInfo {
  command: string;
  label: string;
  status: CommandJobStatus;
  message: string | null;
  active: boolean;
  activeCount: number;
  finishedAt: number | null;
}
