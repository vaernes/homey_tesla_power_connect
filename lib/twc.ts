import { isIP } from 'node:net';
import { TWCVersion } from './version';
import { TWCLifetime } from './lifetime';
import { TWCVitals } from './vitals';
import { TWCWifiStatus } from './wifi_status';
import { ApiEndpoint, ErrorMsg } from './constants';

const NAN_REGEX = /:nan/g;
const NAN_REPLACEMENT = ':0';

export class TWC {

  address: string;
  private readonly vitalsUrl: string;
  private readonly wifiStatusUrl: string;
  private readonly lifetimeUrl: string;
  private readonly versionUrl: string;
  private lastError: string | null = null;
  private readonly timeoutMs: number;

  constructor(address: string, timeoutMs: number = 10000) {
    this.address = address.replace(/^\[([^\]]+)\]$/, '$1');
    this.timeoutMs = timeoutMs;
    const urlAddress = isIP(this.address) === 6
      ? `[${this.address}]`
      : this.address;
    const baseUrl = `http://${urlAddress}/api/1/`;
    this.vitalsUrl = `${baseUrl}${ApiEndpoint.VITALS}`;
    this.wifiStatusUrl = `${baseUrl}${ApiEndpoint.WIFI_STATUS}`;
    this.lifetimeUrl = `${baseUrl}${ApiEndpoint.LIFETIME}`;
    this.versionUrl = `${baseUrl}${ApiEndpoint.VERSION}`;
  }

  getLastError(): string | null {
    return this.lastError;
  }

  private recordFetchError(endpoint: string, error: any): void {
    const cause = error?.cause;
    const causeCode = typeof cause?.code === 'string' ? `${cause.code}: ` : '';
    const causeName = cause?.name && cause.name !== 'Error'
      ? `${cause.name}: `
      : causeCode;
    const causeMessage = cause?.message || cause?.toString();
    const message = causeMessage
      ? `${error?.message || 'fetch failed'} (${causeName}${causeMessage})`
      : (error?.message || 'fetch failed');
    this.lastError = `${endpoint}: ${message}`;
  }

  private clearError(): void {
    this.lastError = null;
  }

  private async fetch(url: string): Promise<Response> {
    const controller = new AbortController();
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);
    try {
      return await fetch(url, { signal: controller.signal });
    } catch (error: any) {
      if (timedOut) {
        throw new Error(`Request timed out after ${this.timeoutMs} ms`, { cause: error });
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  async getVitals(): Promise<TWCVitals | null> {
    try {
      const res = await this.fetch(this.vitalsUrl);
      if (!res.ok) throw Error(`${res.status} - ${res.statusText}`);
      this.clearError();
      return new TWCVitals(await res.json());
    } catch (e: any) {
      this.recordFetchError('[getVitals]', e);
      console.error(`${ErrorMsg.TWC_ERROR}${this.lastError}`);
      return null;
    }
  }

  async getWifiStatus(): Promise<TWCWifiStatus | null> {
    try {
      const res = await this.fetch(this.wifiStatusUrl);
      if (!res.ok) {
        console.error(res.status, res.statusText);
        throw Error(`${res.status} - ${res.statusText}`);
      }
      this.clearError();
      return new TWCWifiStatus(await res.json());
    } catch (e: any) {
      this.recordFetchError('[getWifiStatus]', e);
      console.error(`${ErrorMsg.TWC_ERROR}${this.lastError}`);
      return null;
    }
  }

  async getLifetime(): Promise<TWCLifetime | null> {
    try {
      const res = await this.fetch(this.lifetimeUrl);
      if (!res.ok) throw Error(`${res.status} - ${res.statusText}`);
      let text = await res.text();
      text = text.replace(NAN_REGEX, NAN_REPLACEMENT);
      this.clearError();
      return new TWCLifetime(JSON.parse(text));
    } catch (e: any) {
      this.recordFetchError('[getLifetime]', e);
      console.error(`${ErrorMsg.TWC_ERROR}${this.lastError}`);
      return null;
    }
  }

  async getVersion(): Promise<TWCVersion | null> {
    try {
      const res = await this.fetch(this.versionUrl);
      if (!res.ok) throw Error(`${res.status} - ${res.statusText}`);
      this.clearError();
      return new TWCVersion(await res.json());
    } catch (e: any) {
      this.recordFetchError('[getVersion]', e);
      console.error(`${ErrorMsg.TWC_ERROR}${this.lastError}`);
      return null;
    }
  }
}
