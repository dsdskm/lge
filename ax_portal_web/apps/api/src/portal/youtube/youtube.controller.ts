import { Controller, Get, Header } from "@nestjs/common";
import type { DailyVideoFeed } from "@workflow/shared";
import { Public } from "../../auth/public.decorator.js";
import { YouTubeService } from "./youtube.service.js";

@Controller("youtube")
export class YouTubeController {
  constructor(private readonly youtube: YouTubeService) {}

  @Public()
  @Get("videos")
  @Header("Cache-Control", "no-store")
  getVideos(): Promise<DailyVideoFeed> {
    return this.youtube.getFeed();
  }
}
