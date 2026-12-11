import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '../../common/enums/role.enum';
import { CategoryResponse } from './categories.mapper';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@ApiTags('categories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Public()
  @Get()
  @ApiOkResponse({ type: CategoryResponse, isArray: true })
  findAll(): Promise<CategoryResponse[]> {
    return this.categories.findAll();
  }

  @Public()
  @Get(':category_id')
  @ApiOkResponse({ type: CategoryResponse })
  @ApiNotFoundResponse({ description: 'Category not found' })
  findOne(
    @Param('category_id', ParseIntPipe) category_id: number,
  ): Promise<CategoryResponse> {
    return this.categories.findOne(category_id);
  }

  @Roles(Role.Admin)
  @Post()
  @ApiBearerAuth()
  @ApiCreatedResponse({ type: CategoryResponse })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Admins only' })
  @ApiConflictResponse({ description: 'Duplicate category name' })
  create(@Body() dto: CreateCategoryDto): Promise<CategoryResponse> {
    return this.categories.create(dto);
  }

  @Roles(Role.Admin)
  @Patch(':category_id')
  @ApiBearerAuth()
  @ApiOkResponse({ type: CategoryResponse })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Admins only' })
  @ApiNotFoundResponse({ description: 'Category not found' })
  @ApiConflictResponse({ description: 'Duplicate category name' })
  update(
    @Param('category_id', ParseIntPipe) category_id: number,
    @Body() dto: UpdateCategoryDto,
  ): Promise<CategoryResponse> {
    return this.categories.update(category_id, dto);
  }

  @Roles(Role.Admin)
  @Delete(':category_id')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Admins only' })
  @ApiNotFoundResponse({ description: 'Category not found' })
  @ApiConflictResponse({ description: 'Still used by establishments' })
  remove(
    @Param('category_id', ParseIntPipe) category_id: number,
  ): Promise<void> {
    return this.categories.remove(category_id);
  }
}
