import { execFileSync } from 'node:child_process';
import { X509Certificate, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, readdirSync, copyFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { createSecureContext } from 'node:tls';
import { pcCertificate, writePrivate } from '../src/link.mjs';
import { privateDir,invariant } from '../src/paths.mjs';
import { shaFile } from './assets.mjs';

function ps(source,extra={}) {
  invariant(process.platform==='win32','Run this step on Windows.');
  const shell=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const script="$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; "+source;
  try{return execFileSync(shell,['-NoProfile','-NonInteractive','-Command',script],
    {windowsHide:true,timeout:200000,encoding:'utf8',env:{...process.env,...extra}}).trim()}
  catch{throw Error('Windows could not complete the local setup step. Check PowerShell, .NET Framework 4.8 and your Windows user profile.')}
}
export const certificateRequest=[
  '$rsa=[System.Security.Cryptography.RSA]::Create()',
  '$rsa.KeySize=3072',
  "$req=[System.Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=office-windows.internal',$rsa,[System.Security.Cryptography.HashAlgorithmName]::SHA256,[System.Security.Cryptography.RSASignaturePadding]::Pkcs1)",
  '$req.CertificateExtensions.Add([System.Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($false,$false,0,$true)) | Out-Null',
  '$req.CertificateExtensions.Add([System.Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new([System.Security.Cryptography.X509Certificates.X509KeyUsageFlags]::DigitalSignature,$true)) | Out-Null',
  '$now=[DateTimeOffset]::UtcNow',
  '$cert=$req.CreateSelfSigned($now.AddMinutes(-5),$now.AddDays(365))',
  '$der=[Convert]::ToBase64String($cert.RawData)',
  '$pfx=[Convert]::ToBase64String($cert.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Pfx,$env:OFFICE_EXPORT_PASS))',
  '@{der=$der;pfx=$pfx} | ConvertTo-Json -Compress'
].join('; ');
const dpapi='Add-Type -AssemblyName System.Security; $scope=[System.Security.Cryptography.DataProtectionScope]::CurrentUser; ';
export const protectCommand=dpapi+
  '$plain=[Text.Encoding]::ASCII.GetBytes($env:OFFICE_EXPORT_PASS); '+
  '[Convert]::ToBase64String([System.Security.Cryptography.ProtectedData]::Protect($plain,$null,$scope))';
export const unprotectCommand=dpapi+
  '$sealed=[Convert]::FromBase64String($env:OFFICE_SEALED); '+
  '[Text.Encoding]::ASCII.GetString([System.Security.Cryptography.ProtectedData]::Unprotect($sealed,$null,$scope))';
export function windowsIdentity(folder,execute=ps) {
  const file=join(folder,'identity.json');
  let credentials,passphrase;
  if(existsSync(file)){
    credentials=JSON.parse(readFileSync(file,'utf8'));
    invariant(typeof credentials.wrapped==='string','Expected a Windows user-protected pairing file. Leave the existing file untouched.');
    passphrase=execute(unprotectCommand,{OFFICE_SEALED:credentials.wrapped});
  }else {
    passphrase=randomBytes(32).toString('hex');
    const {pfx,der}=JSON.parse(execute(certificateRequest,{OFFICE_EXPORT_PASS:passphrase}));
    const wrapped=execute(protectCommand,{OFFICE_EXPORT_PASS:passphrase});
    invariant(wrapped&&wrapped!==passphrase&&execute(unprotectCommand,{OFFICE_SEALED:wrapped})===passphrase,'Windows could not protect this connection for the current user.');
    credentials={pfx,der,wrapped};
  }
  const {pfx,der}=credentials;
  const publicIdentity=pcCertificate(new X509Certificate(Buffer.from(der,'base64')).toString());
  const identity={pfx:Buffer.from(pfx,'base64'),passphrase};
  createSecureContext(identity);
  if(!existsSync(file))writeFileSync(file,JSON.stringify(credentials),{mode:0o600,flag:'wx'});
  return {...publicIdentity,...identity};
}
export const expandCommand='Expand-Archive -LiteralPath $env:OFFICE_FROM -DestinationPath $env:OFFICE_TO -Force';
export async function install(folder,archives,execute=ps) {
  const runtime=privateDir(join(folder,'b13368-cuda124'));
  const stamp=join(runtime,'files.json');
  if(!existsSync(stamp)) {
    const hashes={};
    for(const [i,file] of archives.entries()){
      const to=privateDir(join(folder,'extract-'+i));
      execute(expandCommand,{OFFICE_FROM:file,OFFICE_TO:to});
      for(const relative of readdirSync(to,{recursive:true})){
        const name=basename(relative);
        if(name!=='llama-server.exe'&&!name.toLowerCase().endsWith('.dll'))continue;
        const from=join(to,relative);
        if(!/^[0-9A-Za-z._-]+$/.test(name))continue;
        copyFileSync(from,join(runtime,name));
        hashes[name]=await shaFile(from);
      }
    }
    invariant(hashes['llama-server.exe']&&Object.keys(hashes).some(n=>/^cudart.*dll$/i.test(n)),'The release did not include the Windows CUDA runtime.');
    writePrivate(stamp,JSON.stringify(hashes));
  }
  const hashes=JSON.parse(readFileSync(stamp,'utf8'));
  invariant(hashes['llama-server.exe'],'The server receipt is missing.');
  for(const [name,sha] of Object.entries(hashes)){
    invariant(/^[0-9A-Za-z._-]+$/.test(name)&&await shaFile(join(runtime,name))===sha,'Windows runtime has changed. Inspect '+name);
  }
  return join(runtime,'llama-server.exe');
}
export function gpu() {
  const paths=[join(process.env.SystemRoot,'System32','nvidia-smi.exe'),join(process.env.ProgramFiles,'NVIDIA Corporation','NVSMI','nvidia-smi.exe')];
  const exe=paths.find(f=>existsSync(f));
  if(!exe)return {};
  try{
    const first=execFileSync(exe,['--query-gpu=name,memory.free,driver_version','--format=csv,noheader,nounits'],{encoding:'utf8',timeout:6000}).split('\n')[0];
    const [name,available,driver]=first.split(',').map(v=>v.trim());
    return {name,gpuFreeMB:Number(available),driver};
  }catch{return {}}
}
