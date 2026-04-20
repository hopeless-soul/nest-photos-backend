import { Role } from "src/users/enums/role.enum";

export interface JwtPayload {
    userId: string;
    email: string;
    username: string;
    roles: Role[];
}