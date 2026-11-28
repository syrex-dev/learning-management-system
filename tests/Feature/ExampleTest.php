<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ExampleTest extends TestCase
{
    use RefreshDatabase;

    public function test_the_application_redirects_guests_to_sso_authorize(): void
    {
        $this->get('/')->assertRedirect('/sso/authorize');
        $this->get('/sso/authorize')->assertStatus(200);
    }
}
