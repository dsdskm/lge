import "reflect-metadata";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigService } from "@nestjs/config";
import { AppModule } from "./app.module.js";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix("api");
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  const config = app.get(ConfigService);
  const port = Number(config.get("API_PORT", "4310"));
  const host = config.get("HOST", "127.0.0.1");
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    try {
      await app.listen(port, host);
      break;
    } catch (error) {
      const isAddressInUse =
        (error as NodeJS.ErrnoException).code === "EADDRINUSE";
      if (!isAddressInUse || attempt === 10) throw error;
      console.warn(
        `Port ${port} is busy; retrying API startup (${attempt}/10)...`,
      );
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  console.log(`Workflow API listening on http://${host}:${port}`);
}

void bootstrap();
