import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Req } from "@nestjs/common";
import type { AuthenticatedRequest } from "../auth/auth.guard.js";
import { ClawService } from "../auth/claw.service.js";
import { CommunityService } from "./community.service.js";
import {
  BoardQueryDto, CommentBodyDto, CommentMutationTargetDto, CommentTargetDto, CreateCommentDto, CreatePostDto, PageQueryDto, PostBodyDto,
} from "./community.dto.js";

@Controller("board/posts")
export class BoardController {
  constructor(private readonly community: CommunityService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query() query: BoardQueryDto, @Req() request: AuthenticatedRequest) {
    return this.community.listPosts(query, request.authUser);
  }
  @Get(":id")
  @Header("Cache-Control", "no-store")
  get(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.community.getPost(id, request.authUser);
  }
  @Post()
  create(@Body() body: CreatePostDto, @Req() request: AuthenticatedRequest) {
    return this.community.createPost(body, request.authUser);
  }
  @Patch(":id")
  update(@Param("id", ParseUUIDPipe) id: string, @Body() body: PostBodyDto, @Req() request: AuthenticatedRequest) {
    return this.community.updatePost(id, body, request.authUser);
  }
  @Delete(":id")
  delete(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.community.deletePost(id, request.authUser);
  }
}

@Controller("comments/:type/:targetId")
export class CommentsController {
  constructor(private readonly community: CommunityService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Param() target: CommentTargetDto, @Req() request: AuthenticatedRequest) {
    return this.community.listComments(target.type, target.targetId, request.authUser);
  }
  @Post()
  create(@Param() target: CommentTargetDto, @Body() body: CreateCommentDto, @Req() request: AuthenticatedRequest) {
    return this.community.createComment(target.type, target.targetId, body, request.authUser);
  }
  @Patch(":id")
  update(@Param() target: CommentMutationTargetDto,
    @Body() body: CommentBodyDto, @Req() request: AuthenticatedRequest) {
    return this.community.updateComment(target.type, target.targetId, target.id, body.body, request.authUser);
  }
  @Delete(":id")
  delete(@Param() target: CommentMutationTargetDto, @Req() request: AuthenticatedRequest) {
    return this.community.deleteComment(target.type, target.targetId, target.id, request.authUser);
  }
}

@Controller("claw")
export class ClawController {
  constructor(private readonly claw: ClawService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  history(@Query() query: PageQueryDto, @Req() request: AuthenticatedRequest) {
    return this.claw.history(request.authUser.id, query.page);
  }
}
