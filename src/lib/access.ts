export type PortalRoles = { team: string | null; creator: boolean; brands: {id:string;name:string}[] };
export function canEnter(area:string, roles:PortalRoles){return area==='agency'?!!roles.team:area==='creator'?roles.creator:area==='brand'?roles.brands.length>0:false}
export function passwordValid(password:string){return password.length>=8}
export function otherLogin(roles:PortalRoles){return roles.team?'Agency':roles.creator?'Creator':roles.brands.length?'Brand':null}
