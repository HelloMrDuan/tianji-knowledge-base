"""Application-level socket and provider guards for isolated approved QA only.
These guards do not implement or prove operating-system network isolation.
"""
from __future__ import annotations
import argparse
import runpy
from pathlib import Path
import socket
import sys

class GuardRejected(RuntimeError):
    pass

def record(path: Path):
    with path.open("a", encoding="ascii") as f:
        f.write("1\n")

def is_local(host):
    return host in ("127.0.0.1", "::1", "localhost")

def install(counter: Path):
    """Block Python internet-socket connection/bind/send and non-local DNS attempts."""
    inet={socket.AF_INET,socket.AF_INET6}
    def permit(sock, address):
        if sock.family in inet and (not isinstance(address,tuple) or not address
                                    or not is_local(address[0])):
            record(counter)
            raise GuardRejected("non-loopback denied")
    original_connect=socket.socket.connect
    original_connect_ex=socket.socket.connect_ex
    original_bind=socket.socket.bind
    original_sendto=socket.socket.sendto
    original_sendmsg=getattr(socket.socket,"sendmsg",None)
    original_getaddrinfo=socket.getaddrinfo
    original_gethostbyname=socket.gethostbyname
    original_gethostbyname_ex=socket.gethostbyname_ex
    original_gethostbyaddr=socket.gethostbyaddr
    def connect(self,address):
        permit(self,address)
        return original_connect(self,address)
    def connect_ex(self,address):
        permit(self,address)
        return original_connect_ex(self,address)
    def bind(self,address):
        permit(self,address)
        return original_bind(self,address)
    def sendto(self,data,*args):
        if args:
            permit(self,args[-1])
        return original_sendto(self,data,*args)
    def sendmsg(self,buffers,ancdata=(),flags=0,address=None):
        if address is not None:
            permit(self,address)
        return original_sendmsg(self,buffers,ancdata,flags,address) if address is not None else original_sendmsg(self,buffers,ancdata,flags)
    def check_host(host):
        if host is not None and not is_local(host):
            record(counter)
            raise GuardRejected("non-loopback DNS denied")
    def getaddrinfo(host,*args,**kwargs):
        check_host(host)
        return original_getaddrinfo(host,*args,**kwargs)
    def gethostbyname(host):
        check_host(host)
        return original_gethostbyname(host)
    def gethostbyname_ex(host):
        check_host(host)
        return original_gethostbyname_ex(host)
    def gethostbyaddr(host):
        check_host(host)
        return original_gethostbyaddr(host)
    socket.socket.connect=connect
    socket.socket.connect_ex=connect_ex
    socket.socket.bind=bind
    socket.socket.sendto=sendto
    if original_sendmsg is not None:
        socket.socket.sendmsg=sendmsg
    socket.getaddrinfo=getaddrinfo
    socket.gethostbyname=gethostbyname
    socket.gethostbyname_ex=gethostbyname_ex
    socket.gethostbyaddr=gethostbyaddr

class ForbiddenProvider:
    def __init__(self,counter):
        self.counter=Path(counter)
    async def explain(self,*args,**kwargs):
        record(self.counter)
        raise GuardRejected("provider forbidden")

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--counter",required=True,type=Path)
    sub=parser.add_subparsers(dest="mode",required=True)
    run=sub.add_parser("run")
    run.add_argument("script")
    run.add_argument("args",nargs=argparse.REMAINDER)
    serve=sub.add_parser("serve")
    serve.add_argument("--provider-counter",required=True,type=Path)
    serve.add_argument("--port",required=True,type=int)
    ns=parser.parse_args()
    install(ns.counter)
    if ns.mode=="run":
        sys.argv=[ns.script,*ns.args]
        sys.path.insert(0,str(Path(ns.script).resolve().parent))
        sys.path.insert(0,str(Path.cwd()))
        runpy.run_path(ns.script,run_name="__main__")
    else:
        if not 1024 <= ns.port <= 65535:
            raise GuardRejected("invalid loopback port")
        import uvicorn
        from tianji_kb.api import create_app
        app=create_app(provider=ForbiddenProvider(ns.provider_counter))
        uvicorn.run(app,host="127.0.0.1",port=ns.port,access_log=False)

if __name__=="__main__":
    main()
