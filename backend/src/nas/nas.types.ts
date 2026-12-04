export type NasConfig = {
  host: string;
  port: number;
  username: string;
  rootPath: string;
  fingerprint: string;
};

export type NasCredentials = NasConfig & { password: string };

export type NasFile = {
  name: string;
  type: 'directory' | 'file' | 'link' | 'other';
  size: number;
  modified: string | null;
};
