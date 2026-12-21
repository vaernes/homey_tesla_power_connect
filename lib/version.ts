interface VersionData {
  firmware_version?: string;
  git_branch?: string;
  part_number?: string;
  serial_number?: string;
  web_service?: string;
  IEEE1547VfTripsCrc?: string;
  IEEE1547RideThruMomentaryCessationCrc?: string;
  IEEE1547CombinedComplianceCrc?: string;
}

export class TWCVersion {
  private readonly data: VersionData;

  public constructor(json: any) {
    this.data = json || {};
  }

  public getFirmwareVersion(): string {
    return (this.data.firmware_version || '').toString();
  }

  public getGitBranch(): string {
    return (this.data.git_branch || '').toString();
  }

  public getPartNumber(): string {
    return (this.data.part_number || '').toString();
  }

  public getSerialNumber(): string {
    return (this.data.serial_number || '').toString();
  }

  public getWebService(): string {
    return (this.data.web_service || '').toString();
  }

  public getIEEE1547VfTripsCrc(): string {
    return (this.data.IEEE1547VfTripsCrc || '').toString();
  }

  public getIEEE1547RideThruMomentaryCessationCrc(): string {
    return (this.data.IEEE1547RideThruMomentaryCessationCrc || '').toString();
  }

  public getIEEE1547CombinedComplianceCrc(): string {
    return (this.data.IEEE1547CombinedComplianceCrc || '').toString();
  }
}
