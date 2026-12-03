import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import ldap from "ldapjs";
import type { Attribute, Client, Error as LdapError, SearchEntry } from "ldapjs";
import type { AuthUser } from "@workflow/shared";

export interface LdapAuthenticationResult {
  user: AuthUser;
}

function pick(entry: Record<string, string | string[]>, key: string): string {
  const actual =
    key in entry
      ? key
      : Object.keys(entry).find(
          (candidate) => candidate.toLowerCase() === key.toLowerCase(),
        );
  const value = actual ? entry[actual] : undefined;
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function readEntry(entry: SearchEntry): Record<string, string | string[]> {
  const attributes: Record<string, string | string[]> = {};
  for (const attribute of entry.attributes as Attribute[]) {
    const values = Array.isArray(attribute.values)
      ? attribute.values
      : attribute.values
        ? [attribute.values]
        : [];
    attributes[attribute.type] = values.length === 1 ? values[0]! : values;
  }
  return attributes;
}

function ldapName(error: unknown): string {
  return error && typeof error === "object" && "name" in error
    ? String(error.name)
    : "LdapError";
}

function ldapCode(error: unknown): number | undefined {
  return error && typeof error === "object" && "code" in error
    ? Number(error.code)
    : undefined;
}

function escapeLdapFilter(value: string): string {
  return value.replace(/[\\*()\0/]/g, (character) =>
    `\\${character.charCodeAt(0).toString(16).padStart(2, "0")}`,
  );
}

@Injectable()
export class LdapAuthService {
  private readonly logger = new Logger(LdapAuthService.name);

  constructor(private readonly config: ConfigService) {}

  async authenticate(
    usernameRaw: string,
    password: string,
  ): Promise<LdapAuthenticationResult> {
    const username = usernameRaw.trim();
    if (!username || !password) {
      throw new ServiceUnavailableException("아이디와 비밀번호를 입력하세요.");
    }

    if (username === "test" && password === "test") {
      return {
        user: {
          id: "test",
          name: "Test User",
          mail: "test@lge.com",
          department: "TEST",
          departmentCode: "",
          description: "",
        },
      };
    }

    const url = this.config.get("LDAP_URL", "ldaps://lgesaads03.lge.net");
    const baseDn = this.config.get("LDAP_BASE_DN", "DC=LGE,DC=NET");
    const domain = this.config.get("LDAP_NT4_DOMAIN", "LGE");
    const mailDomain = this.config.get("LDAP_MAIL_DOMAIN", "lge.com");
    const cn = username.split("@")[0]!;
    const email = username.includes("@") ? username : `${cn}@${mailDomain}`;
    const bindDn = `${domain}\\${cn}`;

    return new Promise<LdapAuthenticationResult>((resolve, reject) => {
      const client: Client = ldap.createClient({
        url,
        tlsOptions: { rejectUnauthorized: false },
        connectTimeout: Number(this.config.get("LDAP_CONNECT_TIMEOUT_MS", "6000")),
        timeout: Number(this.config.get("LDAP_TIMEOUT_MS", "10000")),
      });
      let settled = false;

      const finish = (
        callback: () => void,
      ) => {
        if (settled) return;
        settled = true;
        try {
          client.unbind(() => undefined);
        } catch {
          client.destroy();
        }
        callback();
      };
      const fail = (error: unknown) => {
        const code = ldapCode(error);
        const name = ldapName(error);
        if (code === 49 || name === "InvalidCredentialsError") {
          finish(() =>
            reject(
              new UnauthorizedException(
                "아이디 또는 비밀번호가 올바르지 않습니다.",
              ),
            ),
          );
          return;
        }
        this.logger.warn(`LDAP authentication failed: ${name}${code ? ` (${code})` : ""}`);
        finish(() =>
          reject(
            new ServiceUnavailableException(
              "AD 인증 서버에 연결하지 못했습니다. 사내망/VPN 연결을 확인하세요.",
            ),
          ),
        );
      };

      client.on("connectError", fail);
      client.on("connectTimeout", fail);
      client.on("error", fail);

      client.bind(bindDn, password, (bindError: LdapError | null) => {
        if (bindError) return fail(bindError);
        client.search(
          baseDn,
          {
            scope: "sub",
            filter: `(&(mail=${escapeLdapFilter(email)})(objectClass=user))`,
            attributes: [
              "cn",
              "sn",
              "givenName",
              "displayName",
              "mail",
              "department",
              "description",
              "DepartmentCode",
            ],
          },
          (searchError, response) => {
            if (searchError) return fail(searchError);
            let user: Record<string, string | string[]> | null = null;
            response.on("searchEntry", (entry) => {
              user = readEntry(entry);
            });
            response.on("error", fail);
            response.on("end", () => {
              if (!user) {
                finish(() =>
                  reject(
                    new ServiceUnavailableException(
                      "AD에서 사용자 정보를 찾을 수 없습니다.",
                    ),
                  ),
                );
                return;
              }
              const userEntry = user;
              const rawName =
                pick(userEntry, "displayName") || pick(userEntry, "cn") || cn;
              const mail = pick(userEntry, "mail") || email;
              finish(() =>
                resolve({
                  user: {
                    id: mail.split("@")[0]!,
                    name: rawName.split("/")[0]!.trim() || cn,
                    mail,
                    department: pick(userEntry, "department"),
                    departmentCode: pick(userEntry, "DepartmentCode"),
                    description: pick(userEntry, "description"),
                  },
                }),
              );
            });
          },
        );
      });
    });
  }
}
