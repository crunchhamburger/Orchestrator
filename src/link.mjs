import https from 'node:https';
import { X509Certificate, randomUUID } from 'node:crypto';
import { writeFileSync, readFileSync, existsSync, renameSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { isIPv4 } from 'node:net';
import { join } from 'node:path';
import { home, privateDir, invariant } from './paths.mjs';
import { run, scratch } from './process.mjs';

export const privateAddress = ip => typeof ip==='string' && isIPv4(ip) &&
  /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|127\.0\.0\.1$)/.test(ip);
export const interfaces = () => Object.values(networkInterfaces()).flat()
  .filter(a=>a.family==='IPv4'&&!a.internal&&privateAddress(a.address)).map(a=>a.address);
export const fingerprint = pem => new X509Certificate(pem).fingerprint256.replaceAll(':','');
export const linkPath = join(home,'peer.json');
export const config = () => existsSync(linkPath)?JSON.parse(readFileSync(linkPath,'utf8')):{role:'local'};
export function writePrivate(path,content) {
  const staging=path+'.'+randomUUID();
  writeFileSync(staging,content,{flag:'wx',mode:0o600});
  renameSync(staging,path);
}
export async function identity(role,dir=home) {
  invariant(['host','air','windows'].includes(role),'Unrecognized device.');
  const folder=privateDir(join(dir,'devices'));
  const cert=join(folder,role+'.pem'),key=join(folder,role+'.key');
  if(!existsSync(cert)&&!existsSync(key)){
    await scratch(async path=>{
      const cn='office-'+role+'.internal';
      const config=['[req]','distinguished_name=dn','prompt=no','x509_extensions=extensions','[dn]','CN='+cn,
        '[extensions]','basicConstraints=critical,CA:FALSE','keyUsage=critical,digitalSignature,keyEncipherment',
        'subjectAltName=DNS:'+cn,'extendedKeyUsage=serverAuth,clientAuth'].join('\n');
      writeFileSync(join(path,'identity.conf'),config);
      const r=await run('/usr/bin/openssl',['req','-x509','-newkey','rsa:3072','-nodes','-sha256','-days','365',
        '-config','identity.conf','-keyout','private.key','-out','public.pem'],{cwd:path,timeout:18000});
      invariant(r.code===0,'The device certificate could not be created.');
      writeFileSync(key,readFileSync(join(path,'private.key')),{flag:'wx',mode:0o600});
      writeFileSync(cert,readFileSync(join(path,'public.pem')),{flag:'wx',mode:0o600});
    });
  }
  const pem=readFileSync(cert,'utf8');
  return {key:readFileSync(key),cert:pem,fingerprint:fingerprint(pem)};
}
export function pcCertificate(pem) {
  invariant(typeof pem==='string'&&pem.length<6500&&/^-----BEGIN CERTIFICATE-----[\r\nA-Za-z0-9+/=]+-----END CERTIFICATE-----\s*$/.test(pem),'Choose only the public office-pc.pem file.');
  const cert=new X509Certificate(pem);
  invariant(cert.subject==='CN=office-windows.internal'&&!cert.ca&&cert.verify(cert.publicKey),'Unexpected desktop identity.');
  invariant(Date.parse(cert.validFrom)<=Date.now()&&Date.parse(cert.validTo)>Date.now(),'Desktop identity is not currently valid.');
  return {cert:cert.toString(),fingerprint:fingerprint(pem),expires:Date.parse(cert.validTo)};
}
export function serverForPeer(identity,peer,handle,pcHandle) {
  const pin=fingerprint(peer);
  let pcPin=null;
  const context={key:identity.key,cert:identity.cert,ca:peer,minVersion:'TLSv1.3'};
  const server=https.createServer({...context,requestCert:true,rejectUnauthorized:true,
    handshakeTimeout:5500,requestTimeout:15000,headersTimeout:7500},(req,res)=>{
    const socket=req.socket;
    if(!socket.authorized||!privateAddress(socket.remoteAddress))return socket.destroy();
    const current=socket.getPeerX509Certificate()?.fingerprint256.replaceAll(':','');
    if(current===pin)return handle(req,res);
    if(pcHandle&&pcPin&&current===pcPin)return pcHandle(req,res);
    socket.destroy();
  });
  server.trustDesktop=pem=>{
    const pc=pem?pcCertificate(pem):null;
    invariant(!pc||pc.fingerprint!==pin,'The controller cannot also be the PC.');
    server.setSecureContext({...context,ca:pc?[peer,pc.cert]:peer});
    pcPin=pc?.fingerprint||null;
    return pc;
  };
  server.on('tlsClientError',()=>{});
  return server;
}
export function peerRequest(identity,peer,host,port,role='host') {
  invariant(privateAddress(host)&&Number.isInteger(port)&&port>=1024&&port<65536,'Expected a private device address and port.');
  const credentials=identity.pfx?{pfx:identity.pfx,passphrase:identity.passphrase}:{key:identity.key,cert:identity.cert};
  return {host,port,agent:false,...credentials,ca:peer,servername:'office-'+role+'.internal',
    minVersion:'TLSv1.3',rejectUnauthorized:true};
}
